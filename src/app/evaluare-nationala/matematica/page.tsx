import type { Metadata } from "next";
import { ExamGrid } from "@/components/exam-grid";
import { nationalEvaluationExamsBySubject } from "@/lib/exams";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({ title: "Matematică · Evaluarea Națională", description: "Subiecte și bareme la Matematică pentru Evaluarea Națională.", path: "/evaluare-nationala/matematica", keywords: ["evaluare nationala matematica", "subiecte matematica clasa a 8-a"] });
const navItems = [
  { id: "romana", label: "Română", href: "/evaluare-nationala/romana" },
  { id: "matematica", label: "Matematică", href: "/evaluare-nationala/matematica" },
];
export default function Page() {
  return <ExamGrid exams={nationalEvaluationExamsBySubject.matematica ?? []} subject="matematica" title="Matematică" homeHref="/evaluare-nationala" homeLabel="Evaluarea Națională" archiveHref="/evaluare-nationala/matematica" navItems={navItems} currentNavId="matematica" readFiltersFromUrl showProfilePicker={false} />;
}
