/** Page numbers on paper. The CSS compiler drops these rules, so this file is served as it is. */
export function PrintRules() {
  // eslint-disable-next-line @next/next/no-css-tags
  return <link rel="stylesheet" href="/print.css" precedence="default" media="print" />;
}
