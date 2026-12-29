// What the benchmark validates. The documents are generated, so that their size can be chosen, and they are the same in
// every run. `errors` is what checkr must report, as { code: number of errors }: a fast wrong answer is no result.
const repeat = (n, make) => Array.from({ length: n }, (_, i) => make(i)).join("\n");
const pad = (n, width) => String(n).padStart(width, "0");

/** A bank statement. `amount` gives the text of the amount of an entry. */
export function statement(entries, amount = (i) => `${(i % 9000) + 1}.25`) {
  const entry = (i) => `<Ntry>
  <NtryRef>${i}</NtryRef><Amt Ccy="EUR">${amount(i)}</Amt><CdtDbtInd>${i % 3 ? "CRDT" : "DBIT"}</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts>
  <BookgDt><Dt>2026-12-${pad((i % 28) + 1, 2)}</Dt></BookgDt><ValDt><Dt>2026-12-${pad((i % 28) + 1, 2)}</Dt></ValDt>
  <BkTxCd><Domn><Cd>PMNT</Cd><Fmly><Cd>RCDT</Cd><SubFmlyCd>ESCT</SubFmlyCd></Fmly></Domn></BkTxCd>
  <NtryDtls><TxDtls>
    <Refs><EndToEndId>E2E-${i}</EndToEndId></Refs><Amt Ccy="EUR">${(i % 9000) + 1}.25</Amt><CdtDbtInd>CRDT</CdtDbtInd>
    <RltdPties><Dbtr><Pty><Nm>Customer ${i}</Nm></Pty></Dbtr></RltdPties><RmtInf><Ustrd>Invoice ${i}</Ustrd></RmtInf>
  </TxDtls></NtryDtls>
</Ntry>`;
  return `<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"><BkToCstmrStmt>
<GrpHdr><MsgId>STMT-1</MsgId><CreDtTm>2026-12-29T06:00:00+01:00</CreDtTm></GrpHdr>
<Stmt><Id>1</Id><Acct><Id><IBAN>NL91ABNA0417164300</IBAN></Id><Ccy>EUR</Ccy></Acct>
<Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">1250.75</Amt><CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-12-28</Dt></Dt></Bal>
${repeat(entries, entry)}
</Stmt></BkToCstmrStmt></Document>`;
}

/** A payment order. `broken` puts three mistakes in it. */
export function paymentOrder(payments, broken = false) {
  const payment = (i) => `<CdtTrfTxInf>
  <PmtId><EndToEndId>PAY-${i}</EndToEndId></PmtId><Amt><InstdAmt Ccy="${broken && i === 0 ? "euro" : "EUR"}">${100 + i}.50</InstdAmt></Amt>
  <CdtrAgt><FinInstnId><BICFI>ABNANL2A</BICFI></FinInstnId></CdtrAgt><Cdtr><Nm>Supplier ${i}</Nm></Cdtr>
  <CdtrAcct><Id><IBAN>${broken && i === 1 ? "unknown" : "NL91ABNA0417164300"}</IBAN></Id></CdtrAcct>
  <RmtInf><Ustrd>Invoice ${i}</Ustrd></RmtInf>
</CdtTrfTxInf>`;
  return `<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.09"><CstmrCdtTrfInitn>
<GrpHdr><MsgId>ORDER-1</MsgId><CreDtTm>${broken ? "yesterday" : "2026-12-29T09:30:00"}</CreDtTm><NbOfTxs>${payments}</NbOfTxs><InitgPty><Nm>Example</Nm></InitgPty></GrpHdr>
<PmtInf><PmtInfId>BATCH-1</PmtInfId><PmtMtd>TRF</PmtMtd><ReqdExctnDt><Dt>2026-12-30</Dt></ReqdExctnDt>
<Dbtr><Nm>Example</Nm></Dbtr><DbtrAcct><Id><IBAN>NL91ABNA0417164300</IBAN></Id></DbtrAcct>
<DbtrAgt><FinInstnId><BICFI>ABNANL2A</BICFI></FinInstnId></DbtrAgt>
${repeat(payments, payment)}
</PmtInf></CstmrCdtTrfInitn></Document>`;
}

export function pom(dependencies) {
  const dependency = (i) =>
    `<dependency><groupId>org.example</groupId><artifactId>library-${i}</artifactId><version>1.${i}.0</version><scope>compile</scope></dependency>`;
  return `<project xmlns="http://maven.apache.org/POM/4.0.0">
<modelVersion>4.0.0</modelVersion><groupId>org.example</groupId><artifactId>app</artifactId><version>1.0.0</version>
<properties><maven.compiler.release>21</maven.compiler.release></properties>
<dependencies>${repeat(dependencies, dependency)}</dependencies>
<build><plugins><plugin><groupId>org.apache.maven.plugins</groupId><artifactId>maven-compiler-plugin</artifactId>
<version>3.13.0</version><configuration><parameters>true</parameters></configuration></plugin></plugins></build>
</project>`;
}

export function track(points) {
  const point = (i) => `<trkpt lat="52.${pad(i % 1e6, 6)}" lon="4.${pad((i * 7) % 1e6, 6)}"><ele>${i % 300}.5</ele>
<time>2026-12-29T${pad(Math.floor(i / 3600) % 24, 2)}:${pad(Math.floor(i / 60) % 60, 2)}:${pad(i % 60, 2)}Z</time><sat>${4 + (i % 8)}</sat></trkpt>`;
  return `<gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1" creator="benchmark">
<metadata><name>Ride</name><time>2026-12-29T00:00:00Z</time></metadata>
<trk><name>Ride</name><trkseg>${repeat(points, point)}</trkseg></trk></gpx>`;
}

const ENTRIES_2MB = 3000;
const ENTRIES_500KB = 750;
const POINTS_2MB = 17_000;

const schemaOnly = (schema) => ({
  name: `${schema} schema only`,
  schema,
  xml: () => "<x/>",
  errors: { UNEXPECTED_ELEMENT: 1 },
});
const valid = (name, schema, xml) => ({ name: `${schema} ${name}`, schema, xml, errors: {} });

/** `large` also gets its memory measured; `thorough` is only for --thorough. */
export const WORKLOADS = [
  ...["camt.053", "pain.001", "maven-pom", "gpx"].map(schemaOnly),
  valid("small", "camt.053", () => statement(5)),
  valid("small", "pain.001", () => paymentOrder(5)),
  valid("small", "maven-pom", () => pom(20)),
  valid("small", "gpx", () => track(20)),
  { name: "pain.001 few errors", schema: "pain.001", xml: () => paymentOrder(5, true), errors: { TYPE_MISMATCH: 1, PATTERN_MISMATCH: 2 } },
  { name: "camt.053 many errors", schema: "camt.053", xml: () => statement(ENTRIES_500KB, () => "n/a"), errors: { TYPE_MISMATCH: ENTRIES_500KB } },
  { ...valid("large", "camt.053", () => statement(ENTRIES_2MB)), large: true },
  { ...valid("large", "gpx", () => track(POINTS_2MB)), large: true },
  { ...valid("very large", "camt.053", () => statement(4 * ENTRIES_2MB)), large: true, thorough: true },
];

/** The errors of a result as { code: number of errors }. */
function countCodes(errors) {
  const counts = {};
  for (const { code } of errors) counts[code] = (counts[code] ?? 0) + 1;
  return counts;
}

/** What is wrong with a result, or null when it has exactly the errors that the workload expects. */
export function verdictProblem(result, expected) {
  const sorted = (counts) => JSON.stringify(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  const actual = countCodes(result.errors);
  if (sorted(actual) === sorted(expected) && result.valid === (result.errors.length === 0)) return null;
  const first = result.errors[0] ? ` First error: ${result.errors[0].message}` : "";
  return `expected errors ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}.${first}`;
}
