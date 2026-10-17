import type { FrameworkRequirement } from "@/src/lib/db/schema";

export type BuiltInFramework = {
  code: string;
  name: string;
  description: string;
  category: string;
  version: string;
  requirements: FrameworkRequirement[];
};

export const BUILT_IN_FRAMEWORKS: BuiltInFramework[] = [
  {
    code: "FDA-21-CFR-11",
    name: "FDA 21 CFR Part 11",
    description:
      "US FDA regulation governing electronic records and electronic signatures for regulated industries. Applies to any computer system used to create, modify, maintain, archive, retrieve, or transmit electronic records required by FDA.",
    category: "data_integrity",
    version: "Current",
    requirements: [
      {
        key: "11_1",
        section: "Validation",
        title: "System Validation",
        description:
          "Validate computer systems to ensure accuracy, reliability, consistent intended performance, and the ability to discern invalid or altered records.",
      },
      {
        key: "11_2",
        section: "Audit Trails",
        title: "Computer-Generated Audit Trails",
        description:
          "Use computer-generated, time-stamped audit trails to independently record the date/time of operator entries and actions that create, modify, or delete electronic records.",
      },
      {
        key: "11_3",
        section: "Electronic Signatures",
        title: "Electronic Signature Uniqueness",
        description:
          "Electronic signatures are unique to each individual. They shall not be reused by, or reassigned to, anyone else.",
      },
      {
        key: "11_4",
        section: "Electronic Signatures",
        title: "Signature Manifestations",
        description:
          "Signed electronic records shall contain information associated with the signing: printed name, date/time, meaning of signature.",
      },
      {
        key: "11_5",
        section: "Access Controls",
        title: "System Access Controls",
        description:
          "Limit system access to authorized individuals with unique user IDs and passwords or equivalent controls.",
      },
      {
        key: "11_6",
        section: "Access Controls",
        title: "Authority Checks",
        description:
          "Use authority checks to ensure that only authorized individuals can use the system, electronically sign a record, access the operation or computer system, or perform the operation at hand.",
      },
      {
        key: "11_7",
        section: "Training",
        title: "Training Documentation",
        description:
          "Use qualified individuals to develop, maintain, and use computerized systems. Document education, training, and experience.",
      },
      {
        key: "11_8",
        section: "Records",
        title: "Record Copies",
        description:
          "Provide accurate and complete copies of records in both human-readable and electronic form suitable for inspection, review, and copying by the agency.",
      },
    ],
  },
  {
    code: "WHO-GLP",
    name: "WHO Good Laboratory Practice",
    description:
      "World Health Organization GLP principles ensure the quality and integrity of non-clinical safety data submitted to regulatory authorities for product registration.",
    category: "lab_practice",
    version: "2nd Edition",
    requirements: [
      {
        key: "glp_1",
        section: "Organization",
        title: "Test Facility Organization",
        description:
          "The test facility management shall document roles, responsibilities, and qualifications of all personnel. An organizational chart shall be maintained.",
      },
      {
        key: "glp_2",
        section: "Quality Assurance",
        title: "Quality Assurance Program",
        description:
          "An independent Quality Assurance (QA) program shall be established to verify that studies comply with GLP principles. QA personnel shall be independent of study conduct.",
      },
      {
        key: "glp_3",
        section: "Facilities",
        title: "Facilities Design & Maintenance",
        description:
          "Test facilities shall be of suitable size, design, and location to meet study requirements. Separation of different test systems or activities shall be ensured.",
      },
      {
        key: "glp_4",
        section: "Equipment",
        title: "Equipment Calibration & Maintenance",
        description:
          "Equipment used to generate, measure, or assess data shall be calibrated, inspected, and maintained on schedule. Calibration and maintenance records shall be kept.",
      },
      {
        key: "glp_5",
        section: "SOPs",
        title: "Standard Operating Procedures",
        description:
          "Written SOPs shall exist for all study activities. They shall be available in the study area and authorized by management. Deviations shall be documented.",
      },
      {
        key: "glp_6",
        section: "Study Plans",
        title: "Study Plans (Protocols)",
        description:
          "Each study shall have an approved, written study plan (protocol) signed by the Study Director before the study begins. Amendments shall be documented.",
      },
      {
        key: "glp_7",
        section: "Data",
        title: "Raw Data Integrity",
        description:
          "Raw data shall be recorded directly, promptly, accurately, and legibly. All original observations shall be preserved in secure archives.",
      },
      {
        key: "glp_8",
        section: "Reports",
        title: "Final Study Reports",
        description:
          "A signed final report shall be prepared for each study. It shall fully describe the study, including methods, results, and the Study Director's interpretation.",
      },
    ],
  },
  {
    code: "OECD-GLP",
    name: "OECD Good Laboratory Practice",
    description:
      "OECD Principles of Good Laboratory Practice — the internationally accepted standard for non-clinical safety testing, forming the basis for mutual recognition of test data among OECD member countries.",
    category: "lab_practice",
    version: "1998 Revision",
    requirements: [
      {
        key: "oecd_1",
        section: "Management",
        title: "Test Facility Management Responsibilities",
        description:
          "Management shall ensure GLP compliance, document personnel roles, maintain an up-to-date list of SOPs, and appoint a Study Director for each study.",
      },
      {
        key: "oecd_2",
        section: "Personnel",
        title: "Study Director Responsibilities",
        description:
          "The Study Director is the single point of control for each study. They must approve the study plan, ensure data integrity, and sign the final report.",
      },
      {
        key: "oecd_3",
        section: "Quality Assurance",
        title: "Quality Assurance Program",
        description:
          "An independent QA program shall verify study conduct, SOPs, and final reports. Inspection findings and management responses shall be documented.",
      },
      {
        key: "oecd_4",
        section: "Documentation",
        title: "Standard Operating Procedures",
        description:
          "Written, authorized SOPs shall cover all phases of study operations. Personnel shall follow SOPs; deviations must be documented and authorized.",
      },
      {
        key: "oecd_5",
        section: "Test Items",
        title: "Test Item Characterization",
        description:
          "Identity, purity, composition, stability, and other characteristics of test items shall be documented and materials properly labeled and stored.",
      },
      {
        key: "oecd_6",
        section: "Archives",
        title: "Retention and Archiving",
        description:
          "Raw data, study plans, final reports, and specimens shall be retained in a secure archive for the period required by applicable regulations.",
      },
    ],
  },
  {
    code: "ISO-17025",
    name: "ISO/IEC 17025",
    description:
      "International standard for the competence of testing and calibration laboratories. Accreditation to this standard demonstrates technical competence and produces valid results.",
    category: "quality",
    version: "2017",
    requirements: [
      {
        key: "iso_1",
        section: "Impartiality",
        title: "Impartiality",
        description:
          "Laboratory activities shall be undertaken impartially and free from undue commercial, financial, or other pressure that could compromise technical objectivity.",
      },
      {
        key: "iso_2",
        section: "Confidentiality",
        title: "Confidentiality",
        description:
          "The laboratory shall protect customer information. Personnel shall not disclose confidential information to unauthorized parties.",
      },
      {
        key: "iso_3",
        section: "Methods",
        title: "Method Validation",
        description:
          "Laboratories shall validate non-standard methods, laboratory-developed methods, and standard methods used beyond their intended scope.",
      },
      {
        key: "iso_4",
        section: "Measurement",
        title: "Measurement Uncertainty",
        description:
          "Laboratories shall identify contributions to measurement uncertainty and evaluate uncertainty using appropriate methods for all calibration and testing activities.",
      },
      {
        key: "iso_5",
        section: "Equipment",
        title: "Equipment Management",
        description:
          "All equipment affecting laboratory results shall be calibrated and/or verified, maintained, and have records of servicing, calibration, and maintenance.",
      },
      {
        key: "iso_6",
        section: "Traceability",
        title: "Metrological Traceability",
        description:
          "Measurement results shall be traceable to the International System of Units (SI) through an unbroken chain of calibrations with stated uncertainties.",
      },
      {
        key: "iso_7",
        section: "Reporting",
        title: "Results Reporting",
        description:
          "Laboratory reports shall accurately, clearly, and unambiguously present results, including sufficient information to interpret them and all required method information.",
      },
      {
        key: "iso_8",
        section: "Complaints",
        title: "Complaints Handling",
        description:
          "A documented process shall exist for receiving, evaluating, and deciding on complaints from customers and other parties.",
      },
    ],
  },
  {
    code: "ALCOA-PLUS",
    name: "ALCOA+ Data Integrity",
    description:
      "ALCOA+ is a data integrity framework used by regulatory agencies (FDA, EMA, WHO) to define the attributes of reliable records. The '+' adds Complete, Consistent, Enduring, and Available to the original ALCOA acronym.",
    category: "data_integrity",
    version: "Current",
    requirements: [
      {
        key: "alcoa_a",
        section: "ALCOA",
        title: "Attributable",
        description:
          "Data must be attributable to the person who generated it, and to the instrument that generated it, with clear linkage between original data and the person/system that created it.",
      },
      {
        key: "alcoa_l",
        section: "ALCOA",
        title: "Legible",
        description:
          "Data must be readable throughout the retention period. Handwritten entries must be legible; electronic data must be accessible and readable long-term.",
      },
      {
        key: "alcoa_c",
        section: "ALCOA",
        title: "Contemporaneous",
        description:
          "Data must be recorded at the time the work is done — not reconstructed from memory or notes. Timestamps on electronic records must be accurate.",
      },
      {
        key: "alcoa_o",
        section: "ALCOA",
        title: "Original",
        description:
          "The first recording of data is the original. Copies must be identified as such. Raw data must be preserved; transcription errors must be avoided.",
      },
      {
        key: "alcoa_ac",
        section: "ALCOA",
        title: "Accurate",
        description:
          "Data must reflect the actual result, without errors or alterations. Corrections must be made by striking through (not obliterating) original entries with explanation.",
      },
      {
        key: "alcoa_co",
        section: "ALCOA+",
        title: "Complete",
        description:
          "All data — including repeat and retest results — must be included. Selective reporting or omission of out-of-specification results is prohibited.",
      },
      {
        key: "alcoa_cn",
        section: "ALCOA+",
        title: "Consistent",
        description:
          "Data practices, numbering, and recording formats must be consistently applied across studies and over time. Date/time formats must be standardized.",
      },
      {
        key: "alcoa_en",
        section: "ALCOA+",
        title: "Enduring",
        description:
          "Data must be recorded on permanent media and retained for the required period. Data recorded on erasable media must be transferred to durable storage promptly.",
      },
      {
        key: "alcoa_av",
        section: "ALCOA+",
        title: "Available",
        description:
          "Data must be readily available for review and inspection throughout the retention period, including by regulatory inspectors during or after the study.",
      },
    ],
  },
  {
    code: "ICH-Q10",
    name: "ICH Q10 Pharmaceutical Quality System",
    description:
      "ICH Q10 describes a model for an effective pharmaceutical quality system based on ISO quality concepts. It applies to drug substance and product development and manufacturing.",
    category: "quality",
    version: "2008",
    requirements: [
      {
        key: "ichq10_1",
        section: "Management",
        title: "Management Responsibilities",
        description:
          "Senior management shall demonstrate commitment to the quality system through resource allocation, quality policy, and periodic management reviews.",
      },
      {
        key: "ichq10_2",
        section: "Risk Management",
        title: "Quality Risk Management",
        description:
          "Systematic processes shall be in place to evaluate, control, communicate, and review risks to quality of the drug product across the product lifecycle.",
      },
      {
        key: "ichq10_3",
        section: "Knowledge",
        title: "Knowledge Management",
        description:
          "Systems for capturing and managing product and process knowledge throughout the lifecycle — from development through discontinuation — shall be established.",
      },
      {
        key: "ichq10_4",
        section: "CAPA",
        title: "Corrective and Preventive Action (CAPA)",
        description:
          "A CAPA system shall be in place to investigate deviations, complaints, and out-of-specification results and implement corrective and preventive measures.",
      },
      {
        key: "ichq10_5",
        section: "Change Control",
        title: "Change Management System",
        description:
          "A formal change control system shall evaluate potential quality impact before changes are implemented and maintain records of all changes.",
      },
      {
        key: "ichq10_6",
        section: "Review",
        title: "Management Review",
        description:
          "Senior management shall periodically review the quality system to assess its continuing suitability, adequacy, and effectiveness.",
      },
    ],
  },
  {
    code: "GCP-ICH-E6",
    name: "GCP – ICH E6(R2)",
    description:
      "International Council for Harmonisation Good Clinical Practice guideline. An international ethical and scientific quality standard for designing, conducting, recording, and reporting clinical trials involving human subjects.",
    category: "clinical",
    version: "R2 (2016)",
    requirements: [
      {
        key: "gcp_1",
        section: "Protocol",
        title: "Clinical Trial Protocol",
        description:
          "A clinical trial shall be conducted in accordance with a protocol approved by an institutional review board (IRB)/independent ethics committee (IEC) before commencement.",
      },
      {
        key: "gcp_2",
        section: "Ethics",
        title: "IRB/IEC Review and Approval",
        description:
          "The IRB/IEC shall review all documents submitted by the investigator and provide written approval before the trial starts, covering subject protection, benefits, and risks.",
      },
      {
        key: "gcp_3",
        section: "Consent",
        title: "Informed Consent",
        description:
          "Each subject shall provide freely given, informed, and voluntary written consent before enrollment. The consent process and form shall be documented and IRB-approved.",
      },
      {
        key: "gcp_4",
        section: "Safety",
        title: "Adverse Event Reporting",
        description:
          "All adverse events and serious adverse events shall be recorded and reported to the sponsor and relevant authorities within required timeframes.",
      },
      {
        key: "gcp_5",
        section: "Data",
        title: "Data Integrity and Source Documents",
        description:
          "All clinical trial data shall be recorded, handled, and stored in a way that ensures accurate reporting, interpretation, and verification. Source document integrity is mandatory.",
      },
      {
        key: "gcp_6",
        section: "Monitoring",
        title: "Trial Monitoring",
        description:
          "The sponsor shall appoint monitors to verify trial conduct, data accuracy, and compliance with the protocol, SOPs, GCP, and applicable regulations.",
      },
    ],
  },
  {
    code: "FAIR-DATA",
    name: "FAIR Data Principles",
    description:
      "The FAIR Principles — Findable, Accessible, Interoperable, Reusable — are guidelines for improving the findability and reuse of scientific data. Required by many funding bodies including NIH, Wellcome Trust, and the EU Horizon programme.",
    category: "data_integrity",
    version: "2016",
    requirements: [
      {
        key: "fair_f1",
        section: "Findable",
        title: "F1 – Persistent Identifiers",
        description:
          "Data and metadata are assigned globally unique and persistent identifiers (e.g., DOIs, ORCIDs, accession numbers).",
      },
      {
        key: "fair_f2",
        section: "Findable",
        title: "F2 – Rich Metadata",
        description:
          "Data are described with rich metadata, including descriptive information about the context, quality, and provenance of the data.",
      },
      {
        key: "fair_f3",
        section: "Findable",
        title: "F3 – Metadata includes data identifier",
        description:
          "Metadata clearly and explicitly include the identifier of the data they describe, linking metadata to the dataset.",
      },
      {
        key: "fair_a1",
        section: "Accessible",
        title: "A1 – Retrievable by Identifier",
        description:
          "Data and metadata are retrievable by their identifier using a standardised communications protocol (e.g., HTTP/HTTPS).",
      },
      {
        key: "fair_a2",
        section: "Accessible",
        title: "A2 – Metadata persistence",
        description:
          "Metadata are accessible even when the data are no longer available, maintaining a record of what existed.",
      },
      {
        key: "fair_i1",
        section: "Interoperable",
        title: "I1 – Formal Knowledge Representation",
        description:
          "Data and metadata use a formal, accessible, shared, and broadly applicable language for knowledge representation (e.g., ontologies, controlled vocabularies).",
      },
      {
        key: "fair_i2",
        section: "Interoperable",
        title: "I2 – FAIR Vocabularies",
        description:
          "Data and metadata use vocabularies that follow FAIR principles and are referenced with identifiers.",
      },
      {
        key: "fair_r1",
        section: "Reusable",
        title: "R1 – Reusability with Provenance",
        description:
          "Data and metadata meet domain-relevant community standards. They include accurate and relevant attributes and clear provenance information.",
      },
      {
        key: "fair_r2",
        section: "Reusable",
        title: "R2 – Clear Usage License",
        description:
          "Data are released with a clear and accessible data usage license, indicating what reuse is permitted.",
      },
    ],
  },
  {
    code: "ISO-9001",
    name: "ISO 9001 Quality Management",
    description:
      "The international standard for quality management systems. Applicable to any organization seeking to demonstrate it consistently provides products and services that meet customer and regulatory requirements.",
    category: "quality",
    version: "2015",
    requirements: [
      {
        key: "iso9001_1",
        section: "Context",
        title: "Context of the Organization",
        description:
          "The organization shall determine external and internal issues relevant to its purpose, and the needs and expectations of interested parties that bear on the quality management system.",
      },
      {
        key: "iso9001_2",
        section: "Leadership",
        title: "Leadership and Commitment",
        description:
          "Top management shall demonstrate leadership by taking accountability for the effectiveness of the quality management system and integrating its requirements into business processes.",
      },
      {
        key: "iso9001_3",
        section: "Documented Information",
        title: "Control of Documented Information",
        description:
          "Documented information required by the quality management system shall be controlled — created, updated, identified, reviewed, and protected from unintended alteration.",
      },
      {
        key: "iso9001_4",
        section: "Competence",
        title: "Competence and Awareness",
        description:
          "The organization shall determine the necessary competence of persons doing work affecting quality performance and ensure they are competent based on education, training, or experience.",
      },
      {
        key: "iso9001_5",
        section: "Operation",
        title: "Operational Planning and Control",
        description:
          "The organization shall plan, implement, and control the processes needed to meet requirements, including defined acceptance criteria and the resources needed.",
      },
      {
        key: "iso9001_6",
        section: "Improvement",
        title: "Nonconformity and Corrective Action",
        description:
          "When a nonconformity occurs, the organization shall react to it, evaluate the need for action to eliminate the cause, and review the effectiveness of any corrective action taken.",
      },
      {
        key: "iso9001_7",
        section: "Evaluation",
        title: "Internal Audit",
        description:
          "The organization shall conduct internal audits at planned intervals to determine whether the quality management system conforms to its own requirements and is effectively implemented.",
      },
      {
        key: "iso9001_8",
        section: "Evaluation",
        title: "Management Review",
        description:
          "Top management shall review the quality management system at planned intervals to ensure its continuing suitability, adequacy, effectiveness, and alignment with strategic direction.",
      },
    ],
  },
  {
    code: "ISO-15189",
    name: "ISO 15189 Medical Laboratories",
    description:
      "International standard specifying requirements for quality and competence in medical laboratories, covering both the management system and the technical requirements for examination processes affecting patients.",
    category: "clinical",
    version: "2022",
    requirements: [
      {
        key: "iso15189_1",
        section: "Personnel",
        clause: "§6.2.2",
        title: "Personnel Competence",
        description:
          "Personnel performing examinations shall be competent to do so, with competence assessed initially and at defined intervals against documented criteria.",
      },
      {
        key: "iso15189_2",
        section: "Equipment",
        // TODO: §6.4 covers equipment generally (acceptance, use instructions,
        // maintenance, records); §6.5 is specifically calibration and
        // metrological traceability. This citation names both because the
        // requirement's own description bundles "calibrated and verified" with
        // "maintenance records" — verify the exact sub-clause split against a
        // licensed copy of ISO 15189:2022 before relying on it in an audit.
        clause: "§6.4, §6.5",
        title: "Equipment Management",
        description:
          "Equipment used for examinations shall be calibrated and verified as fit for purpose before use and at appropriate intervals thereafter, with calibration and maintenance records retained.",
      },
      {
        key: "iso15189_3",
        section: "Traceability",
        // Corrected from §6.4.4 — metrological traceability and calibration
        // are §6.5, not a sub-clause of §6.4. See the TODO on iso15189_2 above:
        // still worth checking against the licensed standard directly.
        clause: "§6.5",
        title: "Metrological Traceability of Results",
        description:
          "Results reported in patient-relevant units shall be traceable to SI units or a stated reference material or reference procedure, through an unbroken chain of comparisons.",
      },
      {
        key: "iso15189_4",
        section: "Examination Processes",
        clause: "§7.3",
        title: "Examination Process Control",
        description:
          "Examination procedures shall be documented, validated or verified for their intended use, and made available at the point of use, covering the pre-, intra-, and post-examination phases.",
      },
      {
        key: "iso15189_5",
        section: "Nonconforming Work",
        clause: "§7.5",
        title: "Nonconforming Examination Work",
        description:
          "The laboratory shall have a procedure to identify and manage examination work that does not conform to its own procedures or agreed requirements, including release-decision criteria.",
      },
      {
        key: "iso15189_6",
        section: "Quality Indicators",
        // Spans two clauses of the harmonised management-system structure
        // rather than naming one — the evidence pack labels this "Theme
        // summary" instead of a single clause citation. See `clause` left
        // unset here, and `topicCitation` in evidence-pack.ts.
        title: "Quality Indicators and Internal Audit",
        description:
          "The laboratory shall establish quality indicators to monitor and evaluate performance across critical aspects of examination, and conduct internal audits at planned intervals.",
      },
      {
        key: "iso15189_7",
        section: "Impartiality",
        clause: "§4.1, §4.2",
        title: "Impartiality and Confidentiality",
        description:
          "Laboratory activities shall be undertaken impartially, and patient information shall be treated as confidential, with access restricted to those with a legitimate need.",
      },
      {
        key: "iso15189_8",
        section: "Reporting",
        clause: "§7.4",
        title: "Reporting of Results",
        description:
          "Results shall be reported accurately, clearly, and unambiguously, including any factors known to affect the validity of the result, and critical results communicated without delay.",
      },
      {
        key: "iso15189_9",
        section: "Data and Records",
        clause: "§7.6, §8.4",
        title: "Control of Data and Information Management, and Control of Records",
        description:
          "Information systems used to acquire, process, record, report, store or retrieve examination data shall be validated, and records shall be controlled against unauthorised or unintended alteration, with retention matching the laboratory's regulatory obligations.",
      },
      {
        key: "iso15189_10",
        section: "Sample Receipt",
        clause: "§7.2.6",
        title: "Sample Receipt, Acceptance and Rejection",
        description:
          "Received samples shall be checked against defined acceptance criteria, with any that do not meet them handled under a documented rejection procedure rather than examined.",
      },
      {
        key: "iso15189_11",
        section: "Result Release",
        clause: "§7.4.1.2",
        title: "Review and Release of Results",
        description:
          "Results shall be reviewed and authorised for release by competent personnel before being reported, distinct from whoever performed the examination.",
      },
      {
        key: "iso15189_12",
        section: "Internal Quality Control",
        clause: "§7.3.7.2",
        title: "Internal Quality Control",
        description:
          "The laboratory shall design internal quality control procedures that verify the attainment of the intended quality of results, using control materials run alongside patient samples.",
      },
      {
        key: "iso15189_13",
        section: "External Quality Assessment",
        clause: "§7.3.7.3",
        title: "External Quality Assessment / Proficiency Testing",
        description:
          "The laboratory shall participate in an external quality assessment programme comparable to its examination procedures, and shall analyse its performance against the results obtained.",
      },
      {
        key: "iso15189_14",
        section: "Management Review",
        clause: "§8.9",
        title: "Management Review",
        description:
          "Top management shall review the laboratory's quality management system at planned intervals to ensure its continuing suitability, adequacy and effectiveness, following a documented procedure.",
      },
    ],
  },
  {
    code: "ISO-13485",
    name: "ISO 13485 Medical Devices QMS",
    description:
      "Quality management system standard specific to organizations involved in the design, production, installation, and servicing of medical devices, aligned to regulatory requirements for device safety and performance.",
    category: "quality",
    version: "2016",
    requirements: [
      {
        key: "iso13485_1",
        section: "Documentation",
        title: "Quality Management System Documentation",
        description:
          "The organization shall document its quality management system, including a quality manual, documented procedures, and records demonstrating conformity to requirements.",
      },
      {
        key: "iso13485_2",
        section: "Management",
        title: "Management Responsibility",
        description:
          "Top management shall provide evidence of commitment to the quality management system and ensure that customer and regulatory requirements are determined and met.",
      },
      {
        key: "iso13485_3",
        section: "Design Controls",
        title: "Design and Development Controls",
        description:
          "Design and development shall follow planned stages with defined inputs, outputs, reviews, verification, validation, and transfer activities, each recorded in the design history file.",
      },
      {
        key: "iso13485_4",
        section: "Purchasing",
        title: "Supplier and Purchasing Control",
        description:
          "The organization shall evaluate and select suppliers based on their ability to supply product in accordance with requirements, with the evaluation criteria and results recorded.",
      },
      {
        key: "iso13485_5",
        section: "Traceability",
        title: "Device Traceability",
        description:
          "The organization shall establish documented procedures for traceability, defining the extent of traceability and the records required, including for implantable devices where applicable.",
      },
      {
        key: "iso13485_6",
        section: "Improvement",
        title: "Corrective and Preventive Action",
        description:
          "The organization shall take action to eliminate the cause of nonconformities and potential nonconformities, appropriate to the effects of the problems encountered.",
      },
      {
        key: "iso13485_7",
        section: "Evaluation",
        title: "Internal Audit",
        description:
          "Internal audits shall be conducted at planned intervals to determine whether the quality management system conforms to planned arrangements and regulatory requirements.",
      },
      {
        key: "iso13485_8",
        section: "Risk Management",
        title: "Risk Management",
        description:
          "The organization shall establish requirements for risk management throughout product realization, documented in a risk management file (see ISO 14971).",
      },
    ],
  },
  {
    code: "GMP",
    name: "Good Manufacturing Practice",
    description:
      "Good Manufacturing Practice under EU GMP Part I and US 21 CFR Part 211 — the quality system governing the manufacture of pharmaceutical and biological products, ensuring products are consistently produced and controlled to quality standards.",
    category: "manufacturing",
    version: "EU GMP Part I / 21 CFR 211",
    requirements: [
      {
        key: "gmp_1",
        section: "Quality System",
        title: "Pharmaceutical Quality System",
        description:
          "Manufacturers shall establish, document, and maintain an effective pharmaceutical quality system involving the active participation of management and personnel in relevant departments.",
      },
      {
        key: "gmp_2",
        section: "Personnel",
        title: "Personnel Qualification and Hygiene",
        description:
          "Personnel shall have the qualification, training, and experience necessary for their role, with initial and continuing training records maintained, and hygiene requirements observed.",
      },
      {
        key: "gmp_3",
        section: "Premises & Equipment",
        title: "Premises and Equipment Qualification",
        description:
          "Premises and equipment shall be located, designed, qualified, and maintained to suit the operations to be carried out, with calibration and preventive maintenance performed on schedule.",
      },
      {
        key: "gmp_4",
        section: "Documentation",
        title: "Documentation System",
        description:
          "A documentation system describing specifications, manufacturing formulae, processing and packaging instructions, and procedures shall be maintained, minimizing transcription errors.",
      },
      {
        key: "gmp_5",
        section: "Production",
        title: "Production and Batch Records",
        description:
          "Production operations shall follow clearly defined procedures, with a batch manufacturing record generated for each batch giving the complete history of manufacture.",
      },
      {
        key: "gmp_6",
        section: "Quality Control",
        title: "Quality Control and Release Testing",
        description:
          "Quality control shall be independent of production, with sampling, testing, and release procedures ensuring materials are not released for use, and products not released for sale, until quality is judged satisfactory.",
      },
      {
        key: "gmp_7",
        section: "Deviations",
        title: "Deviations and Corrective Action",
        description:
          "Deviations from documented procedures shall be recorded, investigated for root cause, and drive corrective and preventive action, with effectiveness verified.",
      },
      {
        key: "gmp_8",
        section: "Self-Inspection",
        title: "Self-Inspection and Quality Audits",
        description:
          "Self-inspections shall be conducted to monitor implementation and compliance with GMP principles and to propose necessary corrective measures, on a planned schedule.",
      },
    ],
  },
  {
    code: "ISO-14971",
    name: "ISO 14971 Risk Management for Medical Devices",
    description:
      "International standard specifying a process for manufacturers to identify hazards associated with medical devices, estimate and evaluate risks, control those risks, and monitor the effectiveness of controls.",
    category: "quality",
    version: "2019",
    requirements: [
      {
        key: "iso14971_1",
        section: "Planning",
        title: "Risk Management Plan",
        description:
          "A risk management plan shall be established for each device, defining the scope, roles and responsibilities, risk acceptability criteria, and verification activities.",
      },
      {
        key: "iso14971_2",
        section: "Analysis",
        title: "Risk Analysis and Hazard Identification",
        description:
          "Known and foreseeable hazards associated with the device shall be identified in both normal and fault conditions, covering the device's intended use and reasonably foreseeable misuse.",
      },
      {
        key: "iso14971_3",
        section: "Evaluation",
        title: "Risk Estimation and Evaluation",
        description:
          "For each identified hazardous situation, the associated risk shall be estimated using the defined severity and probability scales and evaluated against the acceptability criteria.",
      },
      {
        key: "iso14971_4",
        section: "Control",
        title: "Risk Control Measures",
        description:
          "Risk control measures shall be selected in priority order — inherent safety by design, protective measures, then information for safety — and implemented and verified.",
      },
      {
        key: "iso14971_5",
        section: "Residual Risk",
        title: "Residual Risk Evaluation",
        description:
          "After risk controls are implemented, residual risk shall be evaluated against the acceptability criteria, with a benefit-risk analysis performed where residual risk is not acceptable.",
      },
      {
        key: "iso14971_6",
        section: "Post-Production",
        title: "Production and Post-Production Monitoring",
        description:
          "A system shall be in place to collect and review production and post-production information, feeding relevant information back into the risk management process.",
      },
      {
        key: "iso14971_7",
        section: "Review",
        title: "Risk Management Report",
        description:
          "Before commercial release, a risk management report shall confirm the risk management plan has been appropriately implemented and overall residual risk is acceptable.",
      },
    ],
  },
  {
    code: "CLIA",
    name: "CLIA Clinical Laboratory Standards",
    description:
      "Clinical Laboratory Improvement Amendments — US federal standards under 42 CFR Part 493 applicable to all laboratories testing human specimens for health assessment or diagnosis, treatment, or prevention of disease.",
    category: "clinical",
    version: "42 CFR Part 493",
    requirements: [
      {
        key: "clia_1",
        section: "Personnel",
        title: "Personnel Qualifications and Competency",
        description:
          "Testing personnel shall meet the applicable education, training, and experience requirements for the complexity of testing performed, with competency assessed at defined intervals.",
      },
      {
        key: "clia_2",
        section: "Proficiency Testing",
        title: "Proficiency Testing Participation",
        description:
          "The laboratory shall enroll in an approved proficiency testing program for each regulated analyte and successfully participate at the required frequency.",
      },
      {
        key: "clia_3",
        section: "Analytic Systems",
        title: "Quality Control and Calibration",
        description:
          "The laboratory shall establish and follow written quality control procedures, including calibration and calibration verification, appropriate to each test system.",
      },
      {
        key: "clia_4",
        section: "Procedures",
        title: "Procedure Manual",
        description:
          "A procedure manual shall be available at the workbench, current, reviewed annually, and followed by testing personnel without deviation unless authorized.",
      },
      {
        key: "clia_5",
        section: "Pre-Analytic",
        title: "Specimen Handling and Rejection Criteria",
        description:
          "The laboratory shall have a system for specimen submission, handling, and referral, including criteria for specimen acceptability and rejection.",
      },
      {
        key: "clia_6",
        section: "Quality Assessment",
        title: "Corrective Action on Quality Problems",
        description:
          "The laboratory shall have a quality assessment system to identify problems and monitor corrective actions across the pre-analytic, analytic, and post-analytic phases.",
      },
      {
        key: "clia_7",
        section: "Director",
        title: "Laboratory Director Responsibilities",
        description:
          "The laboratory director shall be responsible for the overall operation and administration of the laboratory, including personnel, testing, quality, and safety.",
      },
      {
        key: "clia_8",
        section: "Post-Analytic",
        title: "Report Retention and Critical Value Notification",
        description:
          "Test reports shall be retained for the required period, and results in the critical or panic range shall be immediately communicated to the requesting provider with documentation of that notification.",
      },
    ],
  },
  {
    code: "BIOSAFETY",
    name: "Laboratory Biosafety",
    description:
      "Biosafety principles from the WHO Laboratory Biosafety Manual and the NIH Guidelines for Research Involving Recombinant or Synthetic Nucleic Acid Molecules, governing safe handling of biological agents in the laboratory.",
    category: "safety",
    version: "WHO LBM 4th Ed. / NIH Guidelines",
    requirements: [
      {
        key: "biosafety_1",
        section: "Risk Assessment",
        title: "Biological Risk Assessment",
        description:
          "A documented risk assessment shall be performed for work with each biological agent, identifying the risk group, hazard characteristics, and the procedures capable of generating aerosols or exposure.",
      },
      {
        key: "biosafety_2",
        section: "Containment",
        title: "Containment Level Determination",
        description:
          "The containment level and required engineering controls (e.g., biosafety cabinet class) shall be assigned based on the risk assessment and documented with justification.",
      },
      {
        key: "biosafety_3",
        section: "Personnel",
        title: "Training and Competency",
        description:
          "Personnel working with biological agents shall be trained in the relevant techniques, safety equipment, and emergency procedures before beginning work, with competency verified.",
      },
      {
        key: "biosafety_4",
        section: "Procedures",
        title: "Biosafety Standard Operating Procedures",
        description:
          "Written procedures shall cover safe handling, storage, transport, decontamination, and waste disposal for biological agents, and shall be available at the point of use.",
      },
      {
        key: "biosafety_5",
        section: "Incidents",
        title: "Incident and Exposure Reporting",
        description:
          "A procedure shall exist for reporting and investigating spills, exposures, and near-misses involving biological agents, with corrective action tracked to closure.",
      },
      {
        key: "biosafety_6",
        section: "Oversight",
        title: "Institutional Biosafety Committee Oversight",
        description:
          "Work involving recombinant or synthetic nucleic acids, or agents above risk group 1, shall be reviewed and approved by an institutional biosafety committee before it begins.",
      },
      {
        key: "biosafety_7",
        section: "Waste",
        title: "Decontamination and Waste Disposal",
        description:
          "Validated decontamination methods shall be used for biological waste, with the waste stream, contact time, and disposal route documented for each category of waste generated.",
      },
    ],
  },
  {
    code: "COSHH-OSHA",
    name: "Chemical Hygiene & Hazard Control",
    description:
      "Control of substances hazardous to health under COSHH (UK) and the OSHA Laboratory Standard (29 CFR 1910.1450, US) — requirements for assessing and controlling chemical exposure risks in the laboratory.",
    category: "safety",
    version: "COSHH 2002 / 29 CFR 1910.1450",
    requirements: [
      {
        key: "coshh_1",
        section: "Chemical Hygiene Plan",
        title: "Chemical Hygiene / COSHH Plan",
        description:
          "A written chemical hygiene plan (or COSHH policy) shall be established, describing the laboratory's approach to identifying, assessing, and controlling exposure to hazardous substances.",
      },
      {
        key: "coshh_2",
        section: "Risk Assessment",
        title: "Substance Risk Assessment",
        description:
          "A documented risk assessment shall be completed for each hazardous substance in use, covering exposure route, quantity, frequency, and the controls required before work proceeds.",
      },
      {
        key: "coshh_3",
        section: "Information",
        title: "Safety Data Sheet Accessibility",
        description:
          "Current safety data sheets shall be readily accessible to personnel for every hazardous substance held or used in the laboratory.",
      },
      {
        key: "coshh_4",
        section: "Training",
        title: "Hazard Communication Training",
        description:
          "Personnel shall receive training on the hazards of substances they work with, the controls in place, and emergency procedures, before working with those substances unsupervised.",
      },
      {
        key: "coshh_5",
        section: "Monitoring",
        title: "Exposure Monitoring and Health Surveillance",
        description:
          "Where exposure could exceed a workplace exposure limit, exposure monitoring and, where indicated, health surveillance shall be conducted and the results recorded.",
      },
      {
        key: "coshh_6",
        section: "Incidents",
        title: "Incident and Near-Miss Reporting",
        description:
          "A procedure shall exist for reporting and investigating chemical spills, exposures, and near-misses, with corrective action tracked to closure.",
      },
      {
        key: "coshh_7",
        section: "Controls",
        title: "Control Measures and PPE",
        description:
          "Controls shall be applied in hierarchy order — elimination, engineering controls, administrative controls, then personal protective equipment — and PPE selection documented per substance.",
      },
    ],
  },
  {
    code: "GDPR",
    name: "GDPR Data Protection",
    description:
      "EU General Data Protection Regulation (2016/679) — governs the processing of personal data of individuals in the EU, including research data that identifies or can identify a living person (e.g., patient or participant data).",
    category: "privacy",
    version: "(EU) 2016/679",
    requirements: [
      {
        key: "gdpr_1",
        section: "Lawfulness",
        title: "Lawful Basis for Processing",
        description:
          "Each processing activity involving personal data shall have an identified and documented lawful basis under Article 6 (and Article 9 for special category data).",
      },
      {
        key: "gdpr_2",
        section: "Principles",
        title: "Data Minimisation and Purpose Limitation",
        description:
          "Personal data collected shall be adequate, relevant, and limited to what is necessary for the stated purpose, and not further processed in a manner incompatible with that purpose.",
      },
      {
        key: "gdpr_3",
        section: "Data Subject Rights",
        title: "Data Subject Rights",
        description:
          "Processes shall exist to honour data subject rights — access, rectification, erasure, restriction, portability, and objection — within the statutory response timeframe.",
      },
      {
        key: "gdpr_4",
        section: "Accountability",
        title: "Records of Processing Activities",
        description:
          "A record of processing activities shall be maintained, describing the purposes, categories of data and data subjects, recipients, transfers, and retention periods.",
      },
      {
        key: "gdpr_5",
        section: "Security",
        title: "Security of Processing",
        description:
          "Appropriate technical and organisational measures shall be implemented to ensure a level of security appropriate to the risk, including confidentiality, integrity, and access control.",
      },
      {
        key: "gdpr_6",
        section: "Impact Assessment",
        title: "Data Protection Impact Assessment",
        description:
          "Where processing is likely to result in a high risk to individuals, a Data Protection Impact Assessment shall be carried out before the processing begins.",
      },
      {
        key: "gdpr_7",
        section: "Breach Response",
        title: "Breach Notification Procedure",
        description:
          "A procedure shall exist to detect, assess, and, where required, notify a personal data breach to the supervisory authority within 72 hours and to affected individuals without undue delay.",
      },
      {
        key: "gdpr_8",
        section: "Governance",
        title: "Accountability and DPO Function",
        description:
          "The organisation shall be able to demonstrate compliance with GDPR principles, including, where required, the appointment of a Data Protection Officer.",
      },
    ],
  },
  {
    code: "HIPAA",
    name: "HIPAA Security Rule",
    description:
      "US Health Insurance Portability and Accountability Act Security Rule (45 CFR Part 164) — administrative, physical, and technical safeguards required to protect the confidentiality, integrity, and availability of electronic protected health information (ePHI).",
    category: "privacy",
    version: "45 CFR Part 164",
    requirements: [
      {
        key: "hipaa_1",
        section: "Administrative",
        title: "Security Risk Analysis",
        description:
          "An accurate and thorough risk analysis of the potential risks and vulnerabilities to the confidentiality, integrity, and availability of ePHI shall be conducted and kept current.",
      },
      {
        key: "hipaa_2",
        section: "Technical",
        title: "Access Control",
        description:
          "Technical policies and procedures shall limit access to ePHI to only those persons and programs granted access rights, through unique user identification and role-based authorisation.",
      },
      {
        key: "hipaa_3",
        section: "Technical",
        title: "Audit Controls",
        description:
          "Hardware, software, and procedural mechanisms shall record and examine activity in systems that contain or use ePHI.",
      },
      {
        key: "hipaa_4",
        section: "Technical",
        title: "Integrity Controls",
        description:
          "Policies and procedures shall protect ePHI from improper alteration or destruction, with mechanisms to corroborate that ePHI has not been altered or destroyed in an unauthorised manner.",
      },
      {
        key: "hipaa_5",
        section: "Technical",
        title: "Person or Entity Authentication",
        description:
          "Procedures shall verify that a person or entity seeking access to ePHI is the one claimed, before access is granted.",
      },
      {
        key: "hipaa_6",
        section: "Technical",
        title: "Transmission Security",
        description:
          "Technical security measures shall guard against unauthorised access to ePHI transmitted over an electronic communications network.",
      },
      {
        key: "hipaa_7",
        section: "Administrative",
        title: "Workforce Training and Sanctions",
        description:
          "The workforce shall receive training on security policies and procedures, and a sanction policy shall apply to workforce members who fail to comply.",
      },
      {
        key: "hipaa_8",
        section: "Administrative",
        title: "Business Associate Agreements",
        description:
          "Written agreements shall be in place with any business associate that creates, receives, maintains, or transmits ePHI on the covered entity's behalf, requiring appropriate safeguards.",
      },
      {
        key: "hipaa_9",
        section: "Administrative",
        title: "Contingency Plan",
        description:
          "A contingency plan shall be established for responding to an emergency or other occurrence that damages systems containing ePHI, including data backup, disaster recovery, and emergency mode operation.",
      },
    ],
  },
];
