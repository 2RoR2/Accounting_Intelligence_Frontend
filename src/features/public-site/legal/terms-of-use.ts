import type { LegalDocument } from "./types";

/**
 * The terms of use for the test version (LEGAL-01), in English and Bahasa Malaysia. They describe the test
 * service and how to use it; legal clauses that need a decision (liability, governing law, which language
 * prevails) are `[[...]]` placeholders for Jonathan, listed in docs/specs/LEGAL-01.md.
 */
export const TERMS_OF_USE: LegalDocument = {
  en: {
    lang: "en",
    languageName: "English",
    title: "Terms of use",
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
        id: "about",
        title: "About these terms",
        blocks: [
          "These terms apply to the test version of AccordAI during user acceptance testing with SAIC. AccordAI is operated by [[operator's legal name]]. Read them together with the {{privacy}}, which explains what happens to personal data.",
        ],
      },
      {
        id: "test",
        title: "A test service",
        blocks: [
          "AccordAI is a final-year project that is being tested. Its features may change, or be unavailable, while it is tested.",
          "It holds demo data only and is not for real accounting work.",
        ],
      },
      {
        id: "upload",
        title: "What you may upload",
        blocks: [
          {
            list: [
              "Upload only the sample documents you were given, or documents you made up for testing.",
              "Do not upload real client documents, bank statements, identity documents, or anything about a real person or company.",
              "If you upload a real document by mistake, tell us at {{email}} so that we can deal with it.",
            ],
          },
        ],
      },
      {
        id: "account",
        title: "Your account",
        blocks: [
          {
            list: [
              "Keep your password and sign-in codes to yourself, and do not share your account.",
              "Tell us at {{email}} if you think someone else has used your account.",
              "An account that breaks these terms may be disabled.",
            ],
          },
        ],
      },
      {
        id: "ai",
        title: "AI suggestions",
        blocks: [
          "AccordAI reads documents and suggests values, accounts and answers. A suggestion can be wrong. Check each one before you approve it.",
          "AccordAI never approves, posts, pays or files anything by itself. It does not calculate or file tax, and what it shows is not accounting, tax or legal advice.",
        ],
      },
      {
        id: "use",
        title: "Acceptable use",
        blocks: [
          "Do not:",
          {
            list: [
              "try to see or change another company's data;",
              "try to get round sign-in, security checks or the limits of your role;",
              "upload files meant to harm AccordAI or its users, or send it far more requests than normal use needs;",
              "use AccordAI for anything unlawful.",
            ],
          },
        ],
      },
      {
        id: "data",
        title: "Your company's data",
        blocks: [
          "Your company is responsible for the documents it uploads and the records it keeps in AccordAI. We use them only to run AccordAI for your company, as the {{privacy}} describes.",
        ],
      },
      {
        id: "liability",
        title: "Responsibility",
        blocks: ["[[what each party is responsible for, and any limit of liability, to be written and approved before launch]]"],
      },
      {
        id: "law",
        title: "Governing law",
        blocks: ["[[which law governs these terms]]"],
      },
      {
        id: "changes",
        title: "Changes and contact",
        blocks: [
          "We will update these terms when the service changes, and show the new version and date at the top. Questions about these terms: {{email}}.",
          "These terms are in English and Bahasa Malaysia. [[which text prevails if the two differ]]",
        ],
      },
    ],
  },
  ms: {
    lang: "ms",
    languageName: "Bahasa Malaysia",
    title: "Terma penggunaan",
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
        id: "about",
        title: "Tentang terma ini",
        blocks: [
          "Terma ini terpakai bagi versi ujian AccordAI semasa ujian penerimaan pengguna bersama SAIC. AccordAI dikendalikan oleh [[nama sah pengendali]]. Baca terma ini bersama {{privacy}}, yang menerangkan perkara yang berlaku kepada data peribadi.",
        ],
      },
      {
        id: "test",
        title: "Perkhidmatan ujian",
        blocks: [
          "AccordAI ialah projek tahun akhir yang sedang diuji. Cirinya mungkin berubah, atau tidak tersedia, semasa ia diuji.",
          "Ia hanya menyimpan data demo dan bukan untuk kerja perakaunan sebenar.",
        ],
      },
      {
        id: "upload",
        title: "Perkara yang boleh anda muat naik",
        blocks: [
          {
            list: [
              "Muat naik hanya dokumen sampel yang diberikan kepada anda, atau dokumen yang anda reka untuk ujian.",
              "Jangan muat naik dokumen pelanggan sebenar, penyata bank, dokumen pengenalan diri, atau apa-apa tentang individu atau syarikat sebenar.",
              "Jika anda termuat naik dokumen sebenar, beritahu kami di {{email}} supaya kami dapat menguruskannya.",
            ],
          },
        ],
      },
      {
        id: "account",
        title: "Akaun anda",
        blocks: [
          {
            list: [
              "Rahsiakan kata laluan dan kod log masuk anda, dan jangan kongsi akaun anda.",
              "Beritahu kami di {{email}} jika anda fikir orang lain telah menggunakan akaun anda.",
              "Akaun yang melanggar terma ini boleh dinyahaktifkan.",
            ],
          },
        ],
      },
      {
        id: "ai",
        title: "Cadangan AI",
        blocks: [
          "AccordAI membaca dokumen dan mencadangkan nilai, akaun dan jawapan. Sesuatu cadangan mungkin salah. Semak setiap satu sebelum anda meluluskannya.",
          "AccordAI tidak sekali-kali meluluskan, mengepos, membayar atau memfailkan apa-apa dengan sendirinya. Ia tidak mengira atau memfailkan cukai, dan apa yang dipaparkannya bukan nasihat perakaunan, cukai atau undang-undang.",
        ],
      },
      {
        id: "use",
        title: "Penggunaan yang dibenarkan",
        blocks: [
          "Jangan:",
          {
            list: [
              "cuba melihat atau mengubah data syarikat lain;",
              "cuba memintas log masuk, semakan keselamatan atau had peranan anda;",
              "memuat naik fail yang bertujuan merosakkan AccordAI atau penggunanya, atau menghantar permintaan yang jauh melebihi keperluan penggunaan biasa;",
              "menggunakan AccordAI untuk apa-apa yang menyalahi undang-undang.",
            ],
          },
        ],
      },
      {
        id: "data",
        title: "Data syarikat anda",
        blocks: [
          "Syarikat anda bertanggungjawab ke atas dokumen yang dimuat naiknya dan rekod yang disimpannya dalam AccordAI. Kami menggunakannya hanya untuk menjalankan AccordAI bagi syarikat anda, seperti yang diterangkan dalam {{privacy}}.",
        ],
      },
      {
        id: "liability",
        title: "Tanggungjawab",
        blocks: ["[[tanggungjawab setiap pihak, dan sebarang had liabiliti, untuk ditulis dan diluluskan sebelum pelancaran]]"],
      },
      {
        id: "law",
        title: "Undang-undang yang mentadbir",
        blocks: ["[[undang-undang yang mentadbir terma ini]]"],
      },
      {
        id: "changes",
        title: "Perubahan dan hubungan",
        blocks: [
          "Kami akan mengemas kini terma ini apabila perkhidmatan berubah, dan memaparkan versi serta tarikh baharu di bahagian atas. Soalan tentang terma ini: {{email}}.",
          "Terma ini disediakan dalam bahasa Inggeris dan Bahasa Malaysia. [[teks yang terpakai jika kedua-duanya berbeza]]",
        ],
      },
    ],
  },
};
