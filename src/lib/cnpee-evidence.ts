import { z } from "zod";
import reports from "@/data/cnpee-evidence.json";

const text = z.string().trim().min(1);

export const cnpeeEvidenceSchema = z.strictObject({
  examId: text.regex(/^[a-z0-9-]+$/),
  reportTitle: text,
  issuer: z.literal("CNPEE / Ministerul Educației"),
  reportYear: z.int().min(1900).max(2100),
  sourceUrl: z.url({ protocol: /^https$/, hostname: /^(www\.)?edu\.ro$/ })
    .refine((value) => {
      if (!URL.canParse(value)) return false;
      const url = new URL(value);
      return !url.username && !url.password && !url.port && !url.search && !url.hash &&
        url.pathname.startsWith("/sites/default/files/") && url.pathname.endsWith(".pdf");
    }),
  pageRef: text.regex(/^PDF, pp?\. [1-9]\d*(?:–\d+)?(?:, [1-9]\d*(?:–\d+)?)*$/),
  scopeNote: text,
  findings: z.array(text).min(1).readonly(),
}).readonly();

export type CnpeeEvidence = z.infer<typeof cnpeeEvidenceSchema>;

const evidence = z.array(cnpeeEvidenceSchema).readonly().parse(reports);

export function listCnpeeEvidence() {
  return evidence;
}

export function getCnpeeEvidenceForExam(examId: string) {
  return evidence.filter((entry) => entry.examId === examId);
}
