import Link from "next/link";
import { LegalCallout } from "@/src/components/legal/legal-shell";

export default function Post() {
  return (
    <>
      <p>
        A sample doesn&rsquo;t arrive in a laboratory as a database row. It arrives as a tube, a
        swab, a plate — sometimes one at a time, sometimes as a spreadsheet of two hundred of them
        from a field team. What happens between that arrival and an assessor being handed a clean,
        exportable dataset is the part most ELN write-ups skip over. This is a walk through how it
        actually works in Archon: workflows, bulk import, file attachments, and the datasets
        generated from all of it.
      </p>

      <h2 id="start-with-a-workflow-not-a-spreadsheet">
        Start with a workflow, not a spreadsheet
      </h2>
      <p>
        Every sample moves through a <strong>workflow</strong> — a configurable sequence of
        stages, such as intake, processing, QC and storage, defined once per lab rather than
        hard-coded into the product. Each stage can require its own data capture before a sample
        is allowed to move to the next one, so a workflow isn&rsquo;t just a label on a sample —
        it&rsquo;s a gate. A sample can&rsquo;t silently skip QC because someone forgot a field;
        the stage transition simply won&rsquo;t complete until the data it requires exists.
      </p>
      <p>
        This matters more than it sounds like it should, because it&rsquo;s what turns
        &ldquo;we track our samples&rdquo; into something an assessor can verify rather than take
        on faith: the record of which stage a sample was in, and when, is the chain-of-custody
        history itself, not a separate document someone maintains alongside it.
      </p>

      <h2 id="importing-samples-without-retyping-them">
        Importing samples without retyping them
      </h2>
      <p>
        Field teams and instruments produce spreadsheets, not forms filled in one row at a time,
        so bulk import from CSV or Excel is a first-class path rather than an afterthought. It
        runs in two steps on purpose:
      </p>
      <ul>
        <li>
          <strong>Analyze, without writing anything.</strong> Upload the file and Archon parses
          it, infers a type for each column, and proposes both a column mapping and a workflow
          with stages that fit the data — a starting point, not a guess you&rsquo;re stuck with.
        </li>
        <li>
          <strong>Review and correct, then import.</strong> The proposed mapping is shown before
          anything is written, so a column the inference got wrong gets fixed by a person who can
          see it, not silently imported as-is. Only the second step actually creates samples.
        </li>
      </ul>
      <p>
        A single import tops out at a few thousand rows — enough for a real batch from the field,
        small enough that a mistake in the mapping is caught long before it becomes a few thousand
        mislabeled samples.
      </p>

      <h2 id="attaching-what-a-spreadsheet-cant-hold">
        Attaching what a spreadsheet can&rsquo;t hold
      </h2>
      <p>
        A row in a spreadsheet can&rsquo;t hold a chromatogram, a sequencing read or a scan. Files
        attach directly to the sample stage they belong to — or to the notebook entry documenting
        the work — and the accepted formats go well past office documents and images:
        instrument and bioinformatics formats like FASTQ, BAM, VCF, AB1 trace files, mzML and PDB
        structures are all recognized natively, alongside the usual PDFs, spreadsheets and photos.
        Anything server- or browser-executable — scripts, HTML, binaries — is rejected outright,
        and every upload is written to storage under a path scoped to the organization, under a
        filename nobody could guess or steer. Like everything else in the pipeline, the attachment
        itself is an audited event, not a side effect nobody can account for later.
      </p>

      <h2 id="turning-records-into-a-dataset">Turning records into a dataset</h2>
      <p>
        The point of collecting all of this cleanly is that it can be pulled back out cleanly.{" "}
        <strong>Dataset generation</strong> starts from a source — a project, a workflow, or a
        sample folder — then lets you apply filters and choose which columns matter, with a live
        preview so you can see the shape of the extract before committing to it. The result
        exports as CSV, Excel or JSON.
      </p>
      <p>
        The detail that matters more than the export button: Archon stores the source, filters and
        columns that produced each dataset, not just the resulting file. That means the same
        extraction can be re-run later and shown to match — which is a very different claim from
        &ldquo;here&rsquo;s a spreadsheet someone assembled by hand in March, trust that
        it&rsquo;s still accurate.&rdquo;
      </p>

      <LegalCallout>
        <p>
          None of this is a separate export tool bolted on afterward. Workflows shape how samples
          are collected, imports get them in without hand-typing, attachments hold what a
          spreadsheet can&rsquo;t, and datasets are what comes back out — all of it feeding the
          same tamper-evident audit chain we wrote about in{" "}
          <Link href="/blog/what-makes-an-audit-trail-tamper-evident">
            what makes an audit trail actually tamper-evident
          </Link>
          .
        </p>
      </LegalCallout>

      <p>
        The full module-by-module walkthrough, including how this fits alongside protocols and
        compliance readiness, is in <Link href="/docs/guide">the lab workflow guide</Link>. If
        you&rsquo;re comparing this against what you&rsquo;d have to build or maintain yourself,{" "}
        <Link href="/pricing">the pricing page</Link> is the place to see what&rsquo;s free on
        every tier versus what&rsquo;s part of the paid ones.
      </p>
    </>
  );
}
