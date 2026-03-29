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
];
