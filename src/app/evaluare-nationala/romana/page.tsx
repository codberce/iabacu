import type { Metadata } from "next";
import { ExamGrid } from "@/components/exam-grid";
import { nationalEvaluationExamsBySubject } from "@/lib/exams";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({ title: "Română · Evaluarea Națională", description: "Subiecte și bareme la Limba și literatura română pentru Evaluarea Națională.", path: "/evaluare-nationala/romana", keywords: ["evaluare nationala romana", "subiecte romana clasa a 8-a"] });
const navItems = [
  { id: "romana", label: "Română", href: "/evaluare-nationala/romana" },
  { id: "matematica", label: "Matematică", href: "/evaluare-nationala/matematica" },
];
export default function Page() {
  return <ExamGrid exams={nationalEvaluationExamsBySubject.romana ?? []} subject="romana" title="Română" homeHref="/evaluare-nationala" homeLabel="Evaluarea Națională" archiveHref="/evaluare-nationala/romana" navItems={navItems} currentNavId="romana" readFiltersFromUrl showProfilePicker={false} />;
}
