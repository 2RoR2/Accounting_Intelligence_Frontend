import type { LegalDocument } from "./types";

/**
 * The privacy notice (LEGAL-01), in English and Bahasa Malaysia, as Act 709 section 7(3) asks.
 * Every statement describes what the product does today; docs/specs/LEGAL-01.md gives the source of each one in
 * the backend. Change the text here only together with that table. `[[...]]` marks a fact still to be confirmed.
 */
export const PRIVACY_NOTICE: LegalDocument = {
  en: {
    lang: "en",
    languageName: "English",
    title: "Privacy notice",
    draftNote: "Draft for the test version. This wording has not yet been approved by AccordAI or SAIC.",
    facts: [
      { label: "Version", value: "UAT draft 1, 20 December 2026" },
      { label: "Effective date", value: "[[effective date]]" },
      { label: "Operator", value: "[[operator's legal name and registration number]]" },
    ],
    warning: {
      title: "Test version: demo data only",
      text: "AccordAI is in user acceptance testing and holds demo data only. Do not upload real invoices, receipts, bank statements or any other document about a real person or company. Use only the sample documents you were given.",
    },
    sections: [
      {
        id: "who",
        title: "Who we are",
        blocks: [
          "AccordAI (Accounting Intelligence) reads accounting documents, keeps a company's books and helps accountants review them. It is a final-year project by a team at Swinburne University of Technology Sarawak, built with SAIC.",
          "In this notice, “we” means the operator of AccordAI: [[operator's legal name, registration number and postal address]]. This notice explains how we process personal data under Malaysia's Personal Data Protection Act 2010 (Act 709).",
          "A company that uses AccordAI decides which documents it uploads and why. For those documents and the records made from them, we act for that company. [[which party is the data user for documents and records, to settle with SAIC]]",
        ],
      },
      {
        id: "data",
        title: "The personal data we process",
        blocks: [
          "Depending on how you use AccordAI, we process:",
          {
            list: [
              "Account details: your name, work email address, role and company, the status of your account, who invited you and when, and when you last signed in. Your password is kept only as a one-way hash. If you use an authenticator app, its secret is kept encrypted.",
              "Sign-in and security records: each sign-in, failed attempt and account recovery, with its time, its outcome and the network (IP) address it came from. When someone tries to sign in with an email address that has no account, we keep only a short coded fingerprint of that address, not the address itself.",
              "Activity records: an audit log of what each user does in a workspace, such as uploading, correcting, approving or exporting, with the user's name and the time.",
              "Company registration requests: the company's name and registration number; the contact person's name, email address and, if given, phone number; the email addresses of staff to invite; and any notes.",
              "Documents and what is read from them: the files your company uploads and the values read from them, such as names, addresses, registration and tax numbers, amounts and bank transactions. A document can include the names and details of people, such as a supplier's contact person.",
              "Comments and notes that users write on documents.",
              "Questions typed into Ask AccordAI. They are sent to our model provider to produce the answer; AccordAI does not store them.",
            ],
          },
          "AccordAI uses no advertising or analytics trackers. It sets a cookie that keeps you signed in. Your browser also keeps your display choices, such as the light or dark theme, on your own device.",
        ],
      },
      {
        id: "source",
        title: "Where it comes from",
        blocks: [
          {
            list: [
              "From you, when you sign in, use AccordAI, write comments or type questions.",
              "From your company's administrator, who creates your account and invites you.",
              "From the person who asks for a company to be registered, who gives the company's details and the staff to invite.",
              "From the documents your company uploads, which suppliers, customers and banks issued.",
              "From AccordAI itself, which records sign-ins and activity.",
            ],
          },
        ],
      },
      {
        id: "purposes",
        title: "Why we use it",
        blocks: [
          {
            list: [
              "To create and run accounts and let you sign in, including sending sign-in codes, invitations and password reset emails.",
              "To read uploaded documents, suggest values and accounts, and keep your company's books, which a person in your company reviews and approves.",
              "To answer questions in Ask AccordAI.",
              "To review company registration requests.",
              "To keep AccordAI secure: to limit repeated sign-in attempts, detect misuse, investigate problems and keep an audit trail.",
              "To test AccordAI with SAIC during this trial and fix the problems we find.",
            ],
          },
          "We do not sell personal data, and we do not use it for advertising.",
        ],
      },
      {
        id: "ai",
        title: "How AI is used",
        blocks: [
          "When AI reading is on, AccordAI first reads a document on our own server; a scanned image is turned into text there. Before any text goes to the model, email addresses, phone numbers, identity card (NRIC) numbers, and card and bank account numbers are masked. Names, addresses, registration and tax numbers and amounts are not masked, because they are what the model reads.",
          "What the model returns is shown as a suggestion that a person checks and can correct. AccordAI never approves, posts, pays or files anything by itself. It does not calculate or file tax, and it does not start payments.",
        ],
      },
      {
        id: "recipients",
        title: "Who receives it",
        blocks: [
          {
            list: [
              "Your company: its administrators and accountants see your company's documents, records and activity log. Each company sees only its own data.",
              "AccordAI's own administrators, to support companies and review registration requests. They open a company's financial data only through a support session that is logged.",
            ],
          },
          "Service providers that run AccordAI for us. Each receives only what its job needs:",
          {
            list: [
              "Vercel, which hosts the website [[where Vercel processes data]].",
              "Render, which runs the AccordAI server, in Singapore.",
              "Neon, which hosts the database, in Singapore.",
              "[[name of the file storage provider]], an S3-compatible service that stores uploaded files [[where it stores them]].",
              "Brevo, which sends sign-in codes, invitations and other account emails [[where Brevo processes data]].",
              "Groq, our model provider, which runs the model openai/gpt-oss-120b. When AI reading or Ask AccordAI is used, Groq receives the masked text of a document and the questions typed into Ask AccordAI. Groq processes them in the United States and may keep them for up to 30 days [[whether zero data retention is on]]. We will update this notice before we use another model provider.",
            ],
          },
          "Authorities, when the law requires us to disclose data.",
          "Some of these providers process data outside Malaysia, including in Singapore and the United States.",
        ],
      },
      {
        id: "required",
        title: "Whether you must give it",
        blocks: [
          "Your name and work email address are needed for an account. Without them, you cannot be invited or sign in.",
          "To register a company, we need the company's name and registration number and a contact person's name and email address; without them we cannot review the request. A phone number and notes are optional.",
          "Uploading documents, writing comments and using Ask AccordAI are up to you and your company.",
        ],
      },
      {
        id: "choices",
        title: "Your choices",
        blocks: [
          {
            list: [
              "During this trial, use sample documents only, and leave out anything about a real person.",
              "You can choose not to use Ask AccordAI.",
              "You can ask your company's administrator, or us, to disable your account. An account can be disabled but not yet deleted, because company records and the audit log are kept (see “How long we keep it”).",
              "You can write to us at {{email}} to ask us to limit how we process your personal data. We will tell you what we can do and how it affects your use of AccordAI.",
            ],
          },
        ],
      },
      {
        id: "retention",
        title: "How long we keep it",
        blocks: [
          {
            list: [
              "Accounting documents and records: seven years, the period Malaysian law sets for a company's accounting records (Companies Act 2016, section 245; Income Tax Act 1967, section 82).",
              "The audit log, including sign-in records: seven years.",
              "Server logs: [[how long server logs are kept]].",
              "Requests sent to Groq: up to 30 days at Groq, as described above.",
            ],
          },
          "AccordAI does not yet delete data automatically at the end of these periods. [[how data will be deleted at the end of its period]]",
        ],
      },
      {
        id: "security",
        title: "How we protect it",
        blocks: [
          {
            list: [
              "Each company's data is kept apart, and every request is checked against the signed-in user's company.",
              "Passwords are stored as one-way hashes, and signing in also needs a second step: an authenticator app for administrators and a code sent by email for accountants.",
              "Actions are written to an audit log that cannot be changed or deleted.",
              "Personal identifiers are masked before any text reaches the model.",
            ],
          },
          "If a personal data breach happens, it will be handled and reported as Act 709 requires.",
        ],
      },
      {
        id: "rights",
        title: "Your right to access and correct your data",
        blocks: [
          "You have the right to ask for a copy of the personal data we hold about you, and to ask us to correct it if it is inaccurate, incomplete, misleading or out of date (Act 709, sections 30 and 34).",
          "Write to {{email}}. We may ask you to confirm who you are. We will reply within 21 days.",
          "If the data is in documents or records that your company keeps in AccordAI, we will pass your request to your company and tell you that we have done so.",
          "You may also complain to the Personal Data Protection Commissioner.",
        ],
      },
      {
        id: "contact",
        title: "Contact",
        blocks: [
          {
            list: [
              "Email: {{email}}",
              "Post: [[operator's postal address]]",
              "Data protection officer: [[name and contact of the data protection officer, if one is appointed]]",
            ],
          },
        ],
      },
      {
        id: "changes",
        title: "Changes to this notice",
        blocks: [
          "We will update this notice when what AccordAI does with personal data changes, and show the new version and date at the top.",
          "This notice is in English and Bahasa Malaysia. [[which text prevails if the two differ]]",
        ],
      },
    ],
  },
  ms: {
    lang: "ms",
    languageName: "Bahasa Malaysia",
    title: "Notis privasi",
    draftNote: "Draf untuk versi ujian. Teks ini belum diluluskan oleh AccordAI atau SAIC.",
    facts: [
      { label: "Versi", value: "Draf UAT 1, 20 Disember 2026" },
      { label: "Tarikh berkuat kuasa", value: "[[tarikh berkuat kuasa]]" },
      { label: "Pengendali", value: "[[nama sah dan nombor pendaftaran pengendali]]" },
    ],
    warning: {
      title: "Versi ujian: data demo sahaja",
      text: "AccordAI sedang dalam ujian penerimaan pengguna dan hanya menyimpan data demo. Jangan muat naik invois, resit, penyata bank atau apa-apa dokumen lain yang sebenar tentang individu atau syarikat sebenar. Gunakan hanya dokumen sampel yang diberikan kepada anda.",
    },
    sections: [
      {
        id: "who",
        title: "Siapa kami",
        blocks: [
          "AccordAI (Accounting Intelligence) membaca dokumen perakaunan, menyimpan buku akaun syarikat dan membantu akauntan menyemaknya. Ia ialah projek tahun akhir oleh satu pasukan di Swinburne University of Technology Sarawak, yang dibangunkan bersama SAIC.",
          "Dalam notis ini, “kami” bermaksud pengendali AccordAI: [[nama sah, nombor pendaftaran dan alamat pos pengendali]]. Notis ini menerangkan cara kami memproses data peribadi di bawah Akta Perlindungan Data Peribadi 2010 (Akta 709) Malaysia.",
          "Syarikat yang menggunakan AccordAI menentukan dokumen yang dimuat naik dan tujuannya. Bagi dokumen tersebut dan rekod yang dibuat daripadanya, kami bertindak bagi pihak syarikat itu. [[pihak yang menjadi pengguna data bagi dokumen dan rekod, untuk dipersetujui bersama SAIC]]",
        ],
      },
      {
        id: "data",
        title: "Data peribadi yang kami proses",
        blocks: [
          "Bergantung pada cara anda menggunakan AccordAI, kami memproses:",
          {
            list: [
              "Butiran akaun: nama, alamat e-mel kerja, peranan dan syarikat anda, status akaun anda, siapa yang menjemput anda dan bila, serta bila anda kali terakhir log masuk. Kata laluan anda disimpan hanya sebagai cincangan sehala. Jika anda menggunakan aplikasi pengesah, rahsianya disimpan dalam bentuk tersulit.",
              "Rekod log masuk dan keselamatan: setiap log masuk, cubaan yang gagal dan pemulihan akaun, bersama masa, hasil dan alamat rangkaian (IP) asalnya. Apabila seseorang cuba log masuk dengan alamat e-mel yang tidak mempunyai akaun, kami hanya menyimpan cap jari berkod yang pendek bagi alamat itu, bukan alamat itu sendiri.",
              "Rekod aktiviti: log audit tentang perkara yang dilakukan oleh setiap pengguna dalam ruang kerja, seperti memuat naik, membetulkan, meluluskan atau mengeksport, bersama nama pengguna dan masa.",
              "Permohonan pendaftaran syarikat: nama dan nombor pendaftaran syarikat; nama, alamat e-mel dan, jika diberikan, nombor telefon orang yang boleh dihubungi; alamat e-mel kakitangan yang akan dijemput; dan sebarang catatan.",
              "Dokumen dan maklumat yang dibaca daripadanya: fail yang dimuat naik oleh syarikat anda dan nilai yang dibaca daripadanya, seperti nama, alamat, nombor pendaftaran dan cukai, amaun dan transaksi bank. Dokumen boleh mengandungi nama dan butiran individu, seperti orang hubungan pembekal.",
              "Komen dan catatan yang ditulis oleh pengguna pada dokumen.",
              "Soalan yang ditaip dalam Ask AccordAI. Soalan ini dihantar kepada penyedia model kami untuk menghasilkan jawapan; AccordAI tidak menyimpannya.",
            ],
          },
          "AccordAI tidak menggunakan penjejak pengiklanan atau analitik. Ia menetapkan kuki yang memastikan anda kekal log masuk. Pelayar anda juga menyimpan pilihan paparan anda, seperti tema cerah atau gelap, pada peranti anda sendiri.",
        ],
      },
      {
        id: "source",
        title: "Sumber data",
        blocks: [
          {
            list: [
              "Daripada anda, semasa anda log masuk, menggunakan AccordAI, menulis komen atau menaip soalan.",
              "Daripada pentadbir syarikat anda, yang membuat akaun anda dan menjemput anda.",
              "Daripada orang yang memohon pendaftaran syarikat, yang memberikan butiran syarikat dan kakitangan yang akan dijemput.",
              "Daripada dokumen yang dimuat naik oleh syarikat anda, yang dikeluarkan oleh pembekal, pelanggan dan bank.",
              "Daripada AccordAI sendiri, yang merekodkan log masuk dan aktiviti.",
            ],
          },
        ],
      },
      {
        id: "purposes",
        title: "Tujuan kami menggunakannya",
        blocks: [
          {
            list: [
              "Untuk membuat dan mengurus akaun serta membolehkan anda log masuk, termasuk menghantar kod log masuk, jemputan dan e-mel set semula kata laluan.",
              "Untuk membaca dokumen yang dimuat naik, mencadangkan nilai dan akaun, serta menyimpan buku akaun syarikat anda, yang disemak dan diluluskan oleh seseorang dalam syarikat anda.",
              "Untuk menjawab soalan dalam Ask AccordAI.",
              "Untuk menyemak permohonan pendaftaran syarikat.",
              "Untuk memastikan AccordAI selamat: menghadkan cubaan log masuk berulang, mengesan penyalahgunaan, menyiasat masalah dan menyimpan jejak audit.",
              "Untuk menguji AccordAI bersama SAIC semasa percubaan ini dan membaiki masalah yang kami temui.",
            ],
          },
          "Kami tidak menjual data peribadi, dan kami tidak menggunakannya untuk pengiklanan.",
        ],
      },
      {
        id: "ai",
        title: "Cara AI digunakan",
        blocks: [
          "Apabila bacaan AI dihidupkan, AccordAI terlebih dahulu membaca dokumen pada pelayan kami sendiri; imej yang diimbas ditukar kepada teks di situ. Sebelum sebarang teks dihantar kepada model, alamat e-mel, nombor telefon, nombor kad pengenalan (NRIC), serta nombor kad dan akaun bank disembunyikan. Nama, alamat, nombor pendaftaran dan cukai serta amaun tidak disembunyikan, kerana itulah yang dibaca oleh model.",
          "Hasil daripada model dipaparkan sebagai cadangan yang disemak dan boleh dibetulkan oleh seseorang. AccordAI tidak sekali-kali meluluskan, mengepos, membayar atau memfailkan apa-apa dengan sendirinya. Ia tidak mengira atau memfailkan cukai, dan tidak memulakan pembayaran.",
        ],
      },
      {
        id: "recipients",
        title: "Pihak yang menerimanya",
        blocks: [
          {
            list: [
              "Syarikat anda: pentadbir dan akauntannya melihat dokumen, rekod dan log aktiviti syarikat anda. Setiap syarikat hanya melihat datanya sendiri.",
              "Pentadbir AccordAI sendiri, untuk menyokong syarikat dan menyemak permohonan pendaftaran. Mereka membuka data kewangan syarikat hanya melalui sesi sokongan yang direkodkan.",
            ],
          },
          "Penyedia perkhidmatan yang menjalankan AccordAI bagi pihak kami. Setiap satu hanya menerima apa yang diperlukan untuk tugasnya:",
          {
            list: [
              "Vercel, yang mengehos laman web [[lokasi Vercel memproses data]].",
              "Render, yang menjalankan pelayan AccordAI, di Singapura.",
              "Neon, yang mengehos pangkalan data, di Singapura.",
              "[[nama penyedia storan fail]], perkhidmatan serasi S3 yang menyimpan fail yang dimuat naik [[lokasi fail disimpan]].",
              "Brevo, yang menghantar kod log masuk, jemputan dan e-mel akaun yang lain [[lokasi Brevo memproses data]].",
              "Groq, penyedia model kami, yang menjalankan model openai/gpt-oss-120b. Apabila bacaan AI atau Ask AccordAI digunakan, Groq menerima teks dokumen yang telah disembunyikan dan soalan yang ditaip dalam Ask AccordAI. Groq memprosesnya di Amerika Syarikat dan mungkin menyimpannya sehingga 30 hari [[sama ada pengekalan data sifar dihidupkan]]. Kami akan mengemas kini notis ini sebelum menggunakan penyedia model yang lain.",
            ],
          },
          "Pihak berkuasa, apabila undang-undang menghendaki kami mendedahkan data.",
          "Sebahagian penyedia ini memproses data di luar Malaysia, termasuk di Singapura dan Amerika Syarikat.",
        ],
      },
      {
        id: "required",
        title: "Sama ada anda wajib memberikannya",
        blocks: [
          "Nama dan alamat e-mel kerja anda diperlukan untuk akaun. Tanpanya, anda tidak boleh dijemput atau log masuk.",
          "Untuk mendaftarkan syarikat, kami memerlukan nama dan nombor pendaftaran syarikat serta nama dan alamat e-mel orang yang boleh dihubungi; tanpanya kami tidak dapat menyemak permohonan itu. Nombor telefon dan catatan adalah pilihan.",
          "Memuat naik dokumen, menulis komen dan menggunakan Ask AccordAI terpulang kepada anda dan syarikat anda.",
        ],
      },
      {
        id: "choices",
        title: "Pilihan anda",
        blocks: [
          {
            list: [
              "Semasa percubaan ini, gunakan dokumen sampel sahaja, dan jangan masukkan apa-apa tentang individu sebenar.",
              "Anda boleh memilih untuk tidak menggunakan Ask AccordAI.",
              "Anda boleh meminta pentadbir syarikat anda, atau kami, untuk menyahaktifkan akaun anda. Akaun boleh dinyahaktifkan tetapi belum boleh dipadam, kerana rekod syarikat dan log audit disimpan (lihat “Tempoh kami menyimpannya”).",
              "Anda boleh menulis kepada kami di {{email}} untuk meminta kami mengehadkan cara kami memproses data peribadi anda. Kami akan memberitahu anda perkara yang boleh kami lakukan dan kesannya terhadap penggunaan AccordAI anda.",
            ],
          },
        ],
      },
      {
        id: "retention",
        title: "Tempoh kami menyimpannya",
        blocks: [
          {
            list: [
              "Dokumen dan rekod perakaunan: tujuh tahun, iaitu tempoh yang ditetapkan oleh undang-undang Malaysia bagi rekod perakaunan syarikat (Akta Syarikat 2016, seksyen 245; Akta Cukai Pendapatan 1967, seksyen 82).",
              "Log audit, termasuk rekod log masuk: tujuh tahun.",
              "Log pelayan: [[tempoh log pelayan disimpan]].",
              "Permintaan yang dihantar kepada Groq: sehingga 30 hari di Groq, seperti yang diterangkan di atas.",
            ],
          },
          "AccordAI belum memadam data secara automatik pada akhir tempoh ini. [[cara data akan dipadam pada akhir tempohnya]]",
        ],
      },
      {
        id: "security",
        title: "Cara kami melindunginya",
        blocks: [
          {
            list: [
              "Data setiap syarikat diasingkan, dan setiap permintaan disemak berdasarkan syarikat pengguna yang log masuk.",
              "Kata laluan disimpan sebagai cincangan sehala, dan log masuk juga memerlukan langkah kedua: aplikasi pengesah bagi pentadbir dan kod yang dihantar melalui e-mel bagi akauntan.",
              "Tindakan direkodkan dalam log audit yang tidak boleh diubah atau dipadam.",
              "Pengecam peribadi disembunyikan sebelum sebarang teks sampai kepada model.",
            ],
          },
          "Jika berlaku pelanggaran data peribadi, ia akan dikendalikan dan dilaporkan seperti yang dikehendaki oleh Akta 709.",
        ],
      },
      {
        id: "rights",
        title: "Hak anda untuk mengakses dan membetulkan data anda",
        blocks: [
          "Anda berhak meminta salinan data peribadi anda yang kami simpan, dan meminta kami membetulkannya jika data itu tidak tepat, tidak lengkap, mengelirukan atau tidak terkini (Akta 709, seksyen 30 dan 34).",
          "Tulis kepada {{email}}. Kami mungkin meminta anda mengesahkan identiti anda. Kami akan membalas dalam tempoh 21 hari.",
          "Jika data itu terdapat dalam dokumen atau rekod yang disimpan oleh syarikat anda dalam AccordAI, kami akan menyampaikan permintaan anda kepada syarikat anda dan memberitahu anda bahawa kami telah berbuat demikian.",
          "Anda juga boleh membuat aduan kepada Pesuruhjaya Perlindungan Data Peribadi.",
        ],
      },
      {
        id: "contact",
        title: "Hubungi kami",
        blocks: [
          {
            list: [
              "E-mel: {{email}}",
              "Pos: [[alamat pos pengendali]]",
              "Pegawai perlindungan data: [[nama dan butiran hubungan pegawai perlindungan data, jika dilantik]]",
            ],
          },
        ],
      },
      {
        id: "changes",
        title: "Perubahan pada notis ini",
        blocks: [
          "Kami akan mengemas kini notis ini apabila cara AccordAI menggunakan data peribadi berubah, dan memaparkan versi serta tarikh baharu di bahagian atas.",
          "Notis ini disediakan dalam bahasa Inggeris dan Bahasa Malaysia. [[teks yang terpakai jika kedua-duanya berbeza]]",
        ],
      },
    ],
  },
};
