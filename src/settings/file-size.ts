// A size on disk the way Windows Explorer says it: in steps of 1,024, "1.9 GB".
export function fileSize(bytes: number): string {
  const mb = bytes / 1024 ** 2;
  if (mb >= 1000) return `${(mb / 1024).toFixed(1)} GB`;
  if (mb >= 10) return `${Math.round(mb)} MB`;
  if (bytes > 0 && mb < 0.1) return 'under 0.1 MB';
  return bytes === 0 ? '0 MB' : `${mb.toFixed(1)} MB`;
}
