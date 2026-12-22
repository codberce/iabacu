/** Public scope of the offline checks in src/evals/ai-quality.test.ts. */
export const evalSummary = {
  layers: [
    {
      id: "retrieval",
      title: "Subiecte și bareme",
      description:
        "Verificăm numerotarea paginilor, separarea cerințelor III.1.b și III.2.b la matematică, selecția ariilor la fizică și întrebările ambigue.",
    },
    {
      id: "handwriting",
      title: "Scris neclar",
      description:
        "Folosim exemple simulate pentru a verifica semnalarea incertitudinii, păstrarea punctajului estimat și referințele la fotografii.",
    },
    {
      id: "grading",
      title: "Punctaj",
      description:
        "Recalculăm totaluri pentru Bac și Evaluarea Națională. Verificăm regulile pe materii, disciplina olimpiadei și efectul ajustărilor individuale.",
    },
    {
      id: "tutoring",
      title: "Explicații",
      description:
        "Verificăm instrucțiunile pentru explicații pas cu pas, structura răspunsului cerut și ordinea mesajelor din conversație.",
    },
    {
      id: "tools",
      title: "Instrumente și capacitate",
      description:
        "Testăm pseudocodul, expresiile matematice, pragul de cuvinte, unitățile de măsură și eliberarea locurilor pentru cereri AI.",
    },
  ],
  limitations: [
    "Testele rulează local, fără un model AI activ. Nu măsoară calitatea explicațiilor generate sau acuratețea notării lucrărilor reale.",
    "Comparația cu evaluări umane ale scrisului de mână necesită lucrări oferite cu consimțământ. Acest test nu este încă disponibil.",
    "Selecția paginii din barem nu este verificată exhaustiv. La fizică, fragmente similare pot trimite la altă arie.",
  ],
} as const;
