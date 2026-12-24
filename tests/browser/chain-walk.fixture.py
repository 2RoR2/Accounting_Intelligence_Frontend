"""UAT-02: the local backend that chain-walk.spec.ts walks. Test-only; synthetic data; one throwaway database.

    python chain-walk.fixture.py serve    reset the demo company, prepare the day before, then serve the API
    python chain-walk.fixture.py serve screens    the same, with the people and papers layout.spec.ts and columns.spec.ts need
    python chain-walk.fixture.py email    file the walk's email and run the Bills agent's hourly scan once
    python chain-walk.fixture.py tomorrow DOCUMENT BANK_LINE    prepare tomorrow's batch; say who did the walk's own actions

Run it with the backend's own interpreter; chain-walk.config.ts does. docs/CHAIN_WALK.md says what each part stands for.

It refuses any database that is not on 127.0.0.1 or whose name does not contain "chain_walk", and a backend folder with a
.env file, before any shortcut below can run. chain-walk.spec.ts tests the refusals. Keys and passwords are removed from its environment first, so nothing here can reach a hosted service.

What is not the product (docs/CHAIN_WALK.md lists these for the reader too):
- the text model is a script that answers with the demo documents' labels. The reader around it is the real one;
- lanes go live without their evidence, through the backend tests' ``proven()``, and without a fresh sign-in code. Each lane
  is first tried without it, and must be refused;
- tomorrow's batch is prepared by the real route with its date moved on one day;
- the agent's log is dated yesterday for the one prior-day payment, as the backend's AG-17 tests do;
- the emailed document gets an id that the 1-in-20 spot check does not pick;
- sessions are issued here: reserved addresses are sent no sign-in code.
"""
from __future__ import annotations

import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import threading
import time
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace

BACKEND = Path(os.environ["CHAIN_WALK_BACKEND"]).resolve()
WORK = Path(os.environ["CHAIN_WALK_WORK"]).resolve()
STATE = WORK / "state.json"
API_PORT, MODEL_PORT = int(os.environ["CHAIN_WALK_API_PORT"]), int(os.environ["CHAIN_WALK_MODEL_PORT"])
BREAK = os.environ.get("CHAIN_WALK_BREAK", "")
ADMIN, ACCOUNTANT = "co1-admin-1", "co1-acct-1"
MONTH = "2026-07"
# The demo bills used (ai/synthetic/demo_reads/sources): one for the day before, one for the walk.
PRIOR = {"item": "co1-demo-01", "number": "PL-05871", "total": "225.27", "paid": "06/07/2026",
         "payee": "PERUPOK LUDAI PACKAGING"}
WALK = {"item": "co1-demo-03", "number": "MP-04151", "total": "757.71", "paid": "08/07/2026",
        "payee": "MERPAUH PETAI BELALANG POWER"}


def refuse(why: str):
    sys.exit(f"chain-walk: refused. {why}")


def environment() -> None:
    url = os.environ.get("CHAIN_WALK_DATABASE_URL", "")
    # The whole address, not its parsed host: a list of hosts or ?host=... could name another machine.
    if not re.fullmatch(r"postgresql://([^@/?#,]*@)?127\.0\.0\.1(:\d+)?/\w*chain_walk\w*", url):
        refuse('CHAIN_WALK_DATABASE_URL must be a database on 127.0.0.1 with "chain_walk" in its name: it is wiped.')
    if (BACKEND / ".env").exists():
        refuse("The backend folder has a .env file. Use a clean checkout, so no real setting can be read.")
    for name in list(os.environ):
        if re.search(r"KEY|SECRET|TOKEN|PASSWORD|SMTP|BREVO|S3_|AWS_|^AI_|^PG", name):
            del os.environ[name]
    secret_file = WORK / "secret"  # one run's own, so both commands agree
    if not secret_file.exists():
        secret_file.write_text(secrets.token_urlsafe(48), encoding="ascii")
    os.environ.update({
        "APP_ENV": "development", "DATABASE_URL": url, "DB_POOL_SIZE": "6", "AUTH_SECRET": secret_file.read_text(),
        "FRONTEND_ORIGINS": os.environ["CHAIN_WALK_ORIGIN"], "COOKIE_SECURE": "false", "S3_BUCKET": "",
        "EMAIL_PROVIDER": "capture", "QUEUE_BACKEND": "inline", "DOCUMENT_STORAGE_PATH": str(WORK / "storage"),
        "AGENTS": "on", "MAIL_INTAKE": "on", "EXTRACTION_ENGINE": "lite", "OCR_THREADS": "1",
        "AI_EXTRACTION": "text", "AI_PREFILL": "verified", "AI_PROVIDERS": "ollama",
        "AI_OLLAMA_MODEL": "scripted-test-model", "AI_OLLAMA_BASE_URL": f"http://127.0.0.1:{MODEL_PORT}/v1",
        "PYTHONUTF8": "1", "PYTHONDONTWRITEBYTECODE": "1"})
    os.chdir(BACKEND)
    sys.path.insert(0, str(BACKEND))


def say(text: str) -> None:
    print(f"chain-walk: {text}", flush=True)


def serve_model() -> None:
    from tests.integration.demo_reads_script import ScriptedModel

    model = ScriptedModel()

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            messages = json.loads(self.rfile.read(int(self.headers["Content-Length"])))["messages"]
            try:
                answer, _record = model.complete_json(messages[0]["content"], messages[-1]["content"])
                status, body = 200, {"choices": [{"message": {"content": json.dumps(answer)}, "finish_reason": "stop"}]}
            except StopIteration:
                status, body = 400, {"error": "The script knows the demo documents only."}
            data = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *_args):
            pass

    threading.Thread(target=ThreadingHTTPServer(("127.0.0.1", MODEL_PORT), Handler).serve_forever, daemon=True).start()


class Company:
    """The demo company, driven through the API in this process (no server, so no background worker takes a job)."""

    def __init__(self):
        import main  # noqa: F401  the routes register on it
        from database.connection import connect

        self.connect = connect
        with connect() as db:
            rows = db.execute("SELECT * FROM users WHERE role<>'agent' AND tenant_id IS NOT NULL").fetchall()
            self.users = {row["email"].split("@")[0]: row for row in rows}
            self.tenant = self.users[ADMIN]["tenant_id"]

    def one(self, statement: str, *values):
        with self.connect() as db:
            return db.execute(statement, values).fetchone()

    def email(self, bill: dict, *, trusted: bool = True) -> str | None:
        """File one synthetic message through the real intake checks. Returns the document's id once it is read."""
        import uuid

        from scripts.mail import ingest_folder
        from services.intake import filing
        from services.review.risk import spot_check
        from services.routes.documents import routes

        with self.connect() as db:
            code = filing.ensure_address(db, self.tenant)["intake_code"]
        local, domain = filing.intake_address().split("@")
        message = EmailMessage()
        message["From"], message["To"] = self.users[ACCOUNTANT]["email"], f"{local}+{code}@{domain}"
        message["Subject"] = f"SAMPLE bill {bill['number']}"
        message["Message-ID"] = f"<{uuid.uuid4()}@world.test>"
        message.set_content("SAMPLE: a synthetic bill for the chain walk.")
        source = BACKEND / "ai/synthetic/demo_reads/sources" / f"{bill['item']}-SAMPLE.pdf"
        message.add_attachment(source.read_bytes(), maintype="application", subtype="pdf",
                               filename=f"{bill['number']}-SAMPLE.pdf")
        folder = WORK / "mail"
        shutil.rmtree(folder, ignore_errors=True)
        folder.mkdir(parents=True)
        (folder / "bill.eml").write_bytes(message.as_bytes())
        (folder / "bill.eml.json").write_text(json.dumps({
            "sender_checks": "pass" if trusted else "fail", "received_at": datetime.now(UTC).isoformat()}))

        def not_picked():
            return next(found for found in iter(uuid.uuid4, None) if not any(spot_check(found, n) for n in range(1, 6)))

        real, routes.uuid = routes.uuid, SimpleNamespace(**{**vars(uuid), "uuid4": not_picked})
        before = datetime.now(UTC)
        try:
            if ingest_folder.main([str(folder), "--apply"]):
                raise SystemExit("The email was not taken in.")
        finally:
            routes.uuid = real
        until = time.monotonic() + 60
        while time.monotonic() < until:
            row = self.one("SELECT id, status FROM documents WHERE tenant_id=%s AND source_channel='email' AND uploaded_at>=%s",
                           self.tenant, before)
            if row is None or row["status"] not in ("queued", "processing"):
                return row and str(row["id"])
            time.sleep(0.2)
        raise SystemExit("The emailed bill was not read within 60 seconds.")

    def scan(self) -> None:
        """What the dispatcher runs once an hour for the Bills agent, run now, and the jobs it queues."""
        from services.agents.jobs import bills_scan
        bills_scan.run({"tenant_id": self.tenant})
        self.run_jobs()

    def run_jobs(self) -> None:
        from services.agents import dispatcher
        dispatcher.drain(dispatcher.handlers())

    def go_live(self, lane: str) -> str:
        """Switch a lane on, after checking that the product refuses it without evidence. Returns that refusal."""
        from services.agents import lanes, policy, policy_store
        from tests.integration.lane_evidence import proven

        def switch():
            with self.connect() as db:
                figures = policy.lane_figures(lanes.registry()[lane], policy_store.snapshot(db, self.tenant)["settings"])
                policy_store.set_lane(db, self.users[ADMIN], self.tenant, lane, "live", figures, "SAMPLE: local chain walk")

        try:
            switch()
        except policy_store.PolicyRefusal as refusal:
            refused = f"{refusal.status} {refusal.code}"
        else:
            raise SystemExit(f"The lane {lane} went live with no evidence: the go-live gate is not there.")
        with proven():
            switch()
        return refused


def statement(bill: dict, reference: str) -> str:
    return ("Date,Transaction Details,Reference,Withdrawal,Deposit\r\n"
            f"{bill['paid']},SAMPLE DUITNOW TRANSFER TO {bill['payee']},{reference},{bill['total']},\r\n")


def the_day_before(company: Company, tokens: dict, account: str) -> tuple[str, dict]:
    """One bill the Bank agent paid by itself yesterday, and its review batch. Returns the batch's id and each lane's
    refusal before it was switched on."""
    import main
    from fastapi.testclient import TestClient
    from services.admin.demo_company import Api
    from services.agents import ledger
    from tests.integration.test_agent_batches_postgres import Clock

    api = Api(TestClient(main.app, base_url="http://127.0.0.1"), tokens)
    document = company.email(PRIOR)
    gate = {"bill.prepare": company.go_live("bill.prepare")}  # after a first read: the lane is confirmed for the readers in use
    company.scan()
    ask = company.one("""SELECT id FROM agent_actions WHERE tenant_id=%s AND action='document.approve_and_post'
        AND subject_id=%s""", company.tenant, document)
    api.call(ADMIN, "POST", f"/api/agents/actions/{ask['id']}/approve", json={})
    mapping = {"posted_date": "Date", "description": "Transaction Details", "reference": "Reference",
               "debit": "Withdrawal", "credit": "Deposit"}
    preview = api.call(ACCOUNTANT, "POST", "/api/bank/imports",
                       files={"file": ("day-before-SAMPLE.csv", statement(PRIOR, PRIOR["number"]).encode(), "text/csv")},
                       data={"source_bank_account_ref": account, "mapping": json.dumps(mapping), "date_format": "dmy",
                             "default_currency": "MYR"}).json()
    api.call(ACCOUNTANT, "POST", f"/api/bank-imports/{preview['importId']}/confirm")
    company.run_jobs()
    gate["bank.payment"] = company.go_live("bank.payment")
    match = company.one("""SELECT c.id FROM reconciliation_candidates c JOIN bank_transactions t
        ON t.id=c.bank_transaction_id WHERE t.import_id=%s""", preview["importId"])
    api.call(ACCOUNTANT, "POST", f"/api/bank/reconciliation/candidates/{match['id']}/decision", json={
        "candidateId": str(match["id"]), "decision": "confirmed", "expectedRevision": 1, "reason": "SAMPLE: same bill"})
    real, ledger.datetime = ledger.datetime, Clock
    Clock.at = datetime.now(UTC) - timedelta(days=1)
    try:
        company.run_jobs()
    finally:
        ledger.datetime, Clock.at = real, None
    prepared = api.call(ACCOUNTANT, "POST", "/api/agents/batches/prepare", json={}).json()["prepared"]
    if len(prepared) != 1:
        raise SystemExit(f"Expected one prior-day batch, got {len(prepared)}: the Bank agent did not pay the bill.")
    return prepared[0]["id"], gate


def seed(*arguments: str) -> None:
    done = subprocess.run([sys.executable, "services/admin/manage.py", *arguments], capture_output=True, text=True,
                          encoding="utf-8")
    if done.returncode:
        raise SystemExit(f"{arguments[0]} failed:\n{(done.stdout + done.stderr)[-3000:]}")


def screens(company: Company, tokens: dict) -> dict:
    """For layout.spec.ts and columns.spec.ts: a Super Admin with a session, one who signs in with a password, a second
    company with one accountant, a company request that waits, and an emailed bill that waits for a person."""
    import main
    from fastapi.testclient import TestClient
    from security.authentication import create_access_token, hash_password
    from services.admin.demo_company import Api

    password = f"Aa1!{secrets.token_urlsafe(24)}"
    add = """INSERT INTO users(tenant_id,name,email,role,status,password_hash) VALUES (%s,%s,%s,%s,'active',%s) RETURNING *"""
    with company.connect() as db:
        platform = db.execute(add, (None, "SAMPLE Platform Admin", "platform@world.test", "super_admin", None)).fetchone()
        db.execute(add, (None, "SAMPLE Sign-in Admin", "sign-in@world.test", "super_admin", hash_password(password)))
        session = main.issue_session(db, platform)
    api = Api(TestClient(main.app, base_url="http://127.0.0.1"),
              {**tokens, "platform": create_access_token(str(platform["id"]), session[0])})
    asked = [{"company": name, "registration": number, "contact": contact, "email": email, "accounts": 3}
             for name, number, contact, email in (
                 ("SAMPLE Other Company", "SAMPLE-REG-001", "Olive Sample", "olive@world.test"),
                 ("SAMPLE Waiting Company", "SAMPLE-REG-002", "Wendy Sample", "wendy@world.test"))]
    other, _waiting = [api.call("platform", "POST", "/api/company-requests", json=body).json() for body in asked]
    made = api.call("platform", "POST", f"/api/company-requests/{other['id']}/approve", json={"limit": 3}).json()
    with company.connect() as db:
        outsider = db.execute(add, (made["tenantId"], "SAMPLE Outsider", "outsider@world.test", "accountant", None)).fetchone()
        theirs = main.issue_session(db, outsider)
    return {"documentId": company.email(WALK), "tenantId": str(company.tenant), "waiting": asked[1],
            "signIn": {"email": "sign-in@world.test", "password": password},
            "cookies": {"platform": {main.ACCESS: api.tokens["platform"], main.REFRESH: session[1]},
                        "outsider": {main.ACCESS: create_access_token(str(outsider["id"]), theirs[0]), main.REFRESH: theirs[1]}}}


def serve(kind: str = "walk") -> None:
    started = time.monotonic()
    shutil.rmtree(WORK / "storage", ignore_errors=True)
    STATE.unlink(missing_ok=True)
    import psycopg

    # The seeder's own reset clears one company; screens() also leaves people and a company of its own.
    with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as db:  # guarded above: one chain_walk database here
        db.execute("DROP SCHEMA public CASCADE")
        db.execute("CREATE SCHEMA public")
    seed("migrate")
    seed("seed-world", "--size", "demo", "--company", "co1", "--out", str(WORK / "world"), "--reset", "--apply")
    say(f"the demo company is at its start ({time.monotonic() - started:.0f} s)")
    serve_model()
    company = Company()

    import main
    import uvicorn
    from security.authentication import create_access_token
    from services.admin import world_seed
    from services.agents.principals import ensure_agent_users

    with company.connect() as db:
        ensure_agent_users(db, company.tenant)
        sessions = {name: main.issue_session(db, company.users[name]) for name in (ADMIN, ACCOUNTANT)}
    tokens = {name: create_access_token(str(company.users[name]["id"]), found[0]) for name, found in sessions.items()}
    cookies = {role: {main.ACCESS: tokens[name], main.REFRESH: sessions[name][1]}
               for role, name in (("admin", ADMIN), ("accountant", ACCOUNTANT))}
    if kind == "screens":
        state = screens(company, tokens)
        state["cookies"] = {**cookies, **state["cookies"]}
    else:
        _world, book, chosen = world_seed.build("demo", codes=["co1"])
        opening = world_seed.history_statements(book, chosen[0])[-1]
        batch, gate = the_day_before(company, tokens, opening.account_ref)
        reference = f"{WALK['number']}X" if BREAK == "statement" else WALK["number"]
        (WORK / "july-SAMPLE.csv").write_text(statement(WALK, reference), encoding="utf-8", newline="")
        state = {"month": MONTH, "account": opening.account_ref, "openingBalance": str(opening.closing), "prior": PRIOR,
                 "walk": WALK, "batchId": batch, "gate": gate, "statement": str(WORK / "july-SAMPLE.csv"), "cookies": cookies}
    STATE.write_text(json.dumps(state), encoding="utf-8")
    say(f"ready ({time.monotonic() - started:.0f} s)")
    uvicorn.run(main.app, host="127.0.0.1", port=API_PORT, log_level="warning")


def email() -> None:
    company = Company()
    document = company.email(WALK, trusted=BREAK != "email")
    if document:
        company.scan()
    print(json.dumps({"documentId": document}))


def tomorrow(document: str, line: str) -> None:
    """Prepare the batch that would hold today's work, through the real route, as if it were tomorrow."""
    import main
    from fastapi.testclient import TestClient
    from services.admin.demo_company import Api
    from services.agents import batches

    company = Company()
    token = json.loads(STATE.read_text(encoding="utf-8"))["cookies"]["accountant"][main.ACCESS]
    real = batches._today
    batches._today = lambda db, at=None: real(db, datetime.now(UTC) + timedelta(days=1))
    try:
        api = Api(TestClient(main.app, base_url="http://127.0.0.1"), {ACCOUNTANT: token})
        prepared = api.call(ACCOUNTANT, "POST", "/api/agents/batches/prepare", json={}).json()["prepared"]
    finally:
        batches._today = real
    with company.connect() as db:
        done = db.execute("""SELECT a.action, a.tier, e.actor_role AS "by" FROM agent_action_events e
            JOIN agent_actions a ON a.id=e.action_id AND a.tenant_id=e.tenant_id
            WHERE e.tenant_id=%s AND e.event_type='executed' AND a.subject_id::text=ANY(%s) ORDER BY e.created_at""",
                          (company.tenant, [document, line])).fetchall()
        posted = db.execute("""SELECT u.role AS "by" FROM journal_headers j JOIN users u ON u.id=j.posted_by
            WHERE j.tenant_id=%s AND (j.source_type='document' AND j.source_id::text=%s OR j.source_type='settlement'
              AND j.source_id IN (SELECT id FROM settlements WHERE source_id::text=%s))""",
                            (company.tenant, document, line)).fetchall()
    print(json.dumps({"prepared": prepared, "actions": [dict(row) for row in done], "postedBy": [row["by"] for row in posted]}))


if __name__ == "__main__":
    WORK.mkdir(parents=True, exist_ok=True)
    environment()
    {"serve": serve, "email": email, "tomorrow": tomorrow}[sys.argv[1]](*sys.argv[2:])
