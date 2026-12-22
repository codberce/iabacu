// Shared by the browser grid and the server catalog. Keep this data-independent.
export function groupExamsByYear<T extends { year: number; order: number }>(
  exams: readonly T[],
) {
  const years = new Map<number, T[]>();
  for (const exam of exams) {
    const group = years.get(exam.year);
    if (group) group.push(exam);
    else years.set(exam.year, [exam]);
  }

  return [...years].map(([year, group]) => ({
    year,
    exams: group.sort((a, b) => a.order - b.order),
  })).sort((a, b) => b.year - a.year);
}
