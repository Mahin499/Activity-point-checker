export type BranchCode =
  | "ECE"
  | "CSE"
  | "EEE"
  | "ME"
  | "CE"
  | "IT"
  | "AI_DS"
  | "AE"
  | "CHE"
  | "BT"
  | "EI"
  | "GENERAL";

export type SemesterBand = "S1-S2" | "S3-S4" | "S5-S6" | "S7-S8";

export type CurriculumProfile = {
  branchCode: BranchCode;
  branchLabel: string;
  semester: number;
  band: SemesterBand;
  difficultyTarget: "Foundational" | "Core" | "Intermediate" | "Advanced";
  studiedSubjects: string[];
  currentSubjects: string[];
  upcomingSubjects: string[];
  coreKeywords: string[];
  disciplines: string[];
  careerTopics: string[];
  advancedPenaltyKeywords: string[];
};

export const ktuBranches: { code: BranchCode; label: string }[] = [
  { code: "CSE", label: "Computer Science and Engineering (CSE)" },
  { code: "ECE", label: "Electronics and Communication Engineering (ECE)" },
  { code: "EEE", label: "Electrical and Electronics Engineering (EEE)" },
  { code: "ME", label: "Mechanical Engineering (ME)" },
  { code: "CE", label: "Civil Engineering (CE)" },
  { code: "IT", label: "Information Technology (IT)" },
  { code: "AI_DS", label: "Artificial Intelligence & Data Science / ML" },
  { code: "EI", label: "Electronics & Instrumentation Engineering" },
  { code: "AE", label: "Aerospace / Aeronautical Engineering" },
  { code: "CHE", label: "Chemical Engineering" },
  { code: "BT", label: "Biotechnology / Biomedical Engineering" },
];

export function normalizeBranch(raw: string): BranchCode {
  const s = raw.toLowerCase().trim();
  if (!s) return "GENERAL";
  if (
    /\b(?:ai\s*&?\s*(?:ds|ml)|artificial intelligence|data science|machine learning)\b/.test(
      s,
    )
  )
    return "AI_DS";
  if (/\b(?:cse|cs|computer science|computer engineering)\b/.test(s))
    return "CSE";
  if (/\b(?:it|information technology)\b/.test(s)) return "IT";
  if (
    /\b(?:ece|ec|electronics\s*(?:&|and)?\s*communication|applied electronics)\b/.test(
      s,
    )
  )
    return "ECE";
  if (
    /\b(?:eee|ee|electrical\s*(?:&|and)?\s*electronics|electrical engineering)\b/.test(
      s,
    )
  )
    return "EEE";
  if (
    /\b(?:me|mech|mechanical|mechatronics|automobile|production|industrial engineering)\b/.test(
      s,
    )
  )
    return "ME";
  if (/\b(?:ce|civil)\b/.test(s)) return "CE";
  if (/\b(?:ae|aero|aerospace|aeronautical)\b/.test(s)) return "AE";
  if (/\b(?:che|chemical|polymer)\b/.test(s)) return "CHE";
  if (/\b(?:bt|biotech|biotechnology|biomedical|bme)\b/.test(s)) return "BT";
  if (/\b(?:ei|ie|instrumentation)\b/.test(s)) return "EI";
  return "GENERAL";
}

export function semesterBand(sem: number): SemesterBand {
  if (sem <= 2) return "S1-S2";
  if (sem <= 4) return "S3-S4";
  if (sem <= 6) return "S5-S6";
  return "S7-S8";
}

// KTU 2024 Scheme B.Tech curriculum reference by branch and semester range.
const branchCurriculum: Record<
  BranchCode,
  {
    label: string;
    disciplines: string[];
    semesters: Record<
      SemesterBand,
      {
        studied: string[];
        current: string[];
        upcoming: string[];
        keywords: string[];
        career: string[];
      }
    >;
  }
> = {
  ECE: {
    label: "Electronics and Communication Engineering",
    disciplines: [
      "Electrical, Electronics and Communications Engineering",
      "Electronics",
      "Communication",
      "Computer Science and Engineering",
      "Multidisciplinary",
    ],
    semesters: {
      "S1-S2": {
        studied: ["Engineering Mathematics", "Engineering Physics", "Basic Electrical & Electronics"],
        current: [
          "Algorithmic Thinking with Python",
          "Programming in C",
          "Basic Electronics",
          "Network Fundamentals",
          "Engineering Graphics",
        ],
        upcoming: ["Digital System Design", "Network Theory", "Solid State Devices", "Signals and Systems"],
        keywords: [
          "python",
          "c programming",
          "basic electronics",
          "digital",
          "circuit",
          "problem solving",
          "mathematics",
          "calculus",
          "linear algebra",
          "semiconductor",
          "arduino",
        ],
        career: ["coding", "logic", "electronics", "python"],
      },
      "S3-S4": {
        studied: ["Basic Electronics", "Programming in C", "Linear Algebra & Calculus"],
        current: [
          "Digital Electronics",
          "Microcontrollers",
          "Embedded Systems",
          "Signals and Systems",
          "Network Theory",
          "Solid State Devices",
          "Linear Integrated Circuits",
        ],
        upcoming: ["Communication Systems", "Digital Signal Processing", "VLSI Design", "Control Systems"],
        keywords: [
          "embedded",
          "microcontroller",
          "digital electronics",
          "digital circuits",
          "signals and systems",
          "semiconductor",
          "electronic devices",
          "analog",
          "network",
          "iot",
          "internet of things",
          "fpga",
          "verilog",
          "c programming",
        ],
        career: ["embedded", "iot", "microcontroller", "fpga", "pcb"],
      },
      "S5-S6": {
        studied: ["Signals & Systems", "Digital Electronics", "Microcontrollers", "Solid State Devices"],
        current: [
          "Communication Systems",
          "Digital Signal Processing",
          "VLSI Design",
          "Antennas & Wave Propagation",
          "Microwave Engineering",
        ],
        upcoming: ["Wireless Communication", "Optical Communication", "AI/ML for Signal Processing"],
        keywords: [
          "vlsi",
          "cmos",
          "signal processing",
          "dsp",
          "communication",
          "wireless",
          "antenna",
          "rf",
          "microwave",
          "embedded",
          "iot",
          "machine learning",
          "artificial intelligence",
          "verilog",
          "asic",
        ],
        career: ["vlsi", "rtl", "verification", "5g", "ai", "ml", "edge ai"],
      },
      "S7-S8": {
        studied: ["VLSI Design", "DSP", "Communication Systems", "Microcontrollers"],
        current: [
          "Wireless & Mobile Communication",
          "Optical Communication",
          "AI & Machine Learning",
          "Internet of Things",
          "Project Work",
        ],
        upcoming: ["Industry Readiness", "Research & Design"],
        keywords: [
          "wireless",
          "5g",
          "mimo",
          "optical",
          "vlsi",
          "soc",
          "machine learning",
          "deep learning",
          "artificial intelligence",
          "iot",
          "edge",
          "semiconductor",
          "photonics",
          "autonomous",
          "research",
        ],
        career: ["5g", "soc", "deep learning", "autonomous", "semiconductor", "industry"],
      },
    },
  },
  CSE: {
    label: "Computer Science and Engineering",
    disciplines: [
      "Computer Science and Engineering",
      "Artificial Intelligence",
      "Data Science",
      "Mathematics",
      "Multidisciplinary",
    ],
    semesters: {
      "S1-S2": {
        studied: ["Engineering Mathematics", "Basic Engineering"],
        current: [
          "Algorithmic Thinking with Python",
          "Programming in C",
          "Discrete Foundations",
          "Digital 101",
        ],
        upcoming: ["Data Structures", "Object Oriented Programming", "Digital Logic"],
        keywords: [
          "python",
          "c programming",
          "programming",
          "joy of computing",
          "problem solving",
          "discrete mathematics",
          "logic",
          "linux",
          "git",
          "foundations",
        ],
        career: ["python", "coding", "problem solving", "software"],
      },
      "S3-S4": {
        studied: ["Python", "Programming in C", "Engineering Mathematics"],
        current: [
          "Data Structures",
          "Object-Oriented Programming (Java/C++)",
          "Database Management Systems",
          "Operating Systems",
          "Computer Organization & Architecture",
          "Discrete Mathematics",
          "Software Engineering",
        ],
        upcoming: ["Design & Analysis of Algorithms", "Computer Networks", "Theory of Computation"],
        keywords: [
          "data structures",
          "algorithms",
          "java",
          "c++",
          "database",
          "dbms",
          "sql",
          "operating system",
          "computer organization",
          "computer architecture",
          "software engineering",
          "discrete",
          "graph theory",
        ],
        career: ["dsa", "backend", "sql", "java", "software"],
      },
      "S5-S6": {
        studied: ["Data Structures", "DBMS", "Operating Systems", "OOP"],
        current: [
          "Computer Networks",
          "Design and Analysis of Algorithms",
          "Theory of Computation",
          "Compiler Design",
          "Artificial Intelligence",
          "Machine Learning",
          "Web Frameworks",
        ],
        upcoming: ["Cloud Computing", "Cybersecurity", "Distributed Systems"],
        keywords: [
          "computer networks",
          "machine learning",
          "artificial intelligence",
          "deep learning",
          "cybersecurity",
          "network security",
          "cryptography",
          "cloud computing",
          "algorithms",
          "compiler",
          "data science",
          "web",
          "distributed",
        ],
        career: ["machine learning", "cloud", "cybersecurity", "ai", "sde"],
      },
      "S7-S8": {
        studied: ["Computer Networks", "Algorithms", "DBMS", "OS", "AI/ML"],
        current: [
          "Cloud Computing",
          "Cybersecurity",
          "Distributed Systems",
          "Deep Learning",
          "Major Project",
        ],
        upcoming: ["Software Architecture", "Research & Industry Systems"],
        keywords: [
          "cloud",
          "kubernetes",
          "devops",
          "cybersecurity",
          "blockchain",
          "deep learning",
          "llm",
          "generative ai",
          "natural language processing",
          "computer vision",
          "big data",
          "ethical hacking",
          "distributed",
          "quantum",
        ],
        career: ["cloud", "llm", "security", "research", "system design"],
      },
    },
  },
  EEE: {
    label: "Electrical and Electronics Engineering",
    disciplines: [
      "Electrical, Electronics and Communications Engineering",
      "Electrical Engineering",
      "Energy",
      "Control",
      "Multidisciplinary",
    ],
    semesters: {
      "S1-S2": {
        studied: ["Mathematics", "Engineering Physics"],
        current: ["Basic Electrical Engineering", "Programming in C", "Python", "Engineering Mechanics"],
        upcoming: ["Electric Circuit Theory", "DC Machines & Transformers", "Analog Electronics"],
        keywords: [
          "basic electrical",
          "circuit",
          "python",
          "c programming",
          "mathematics",
          "linear algebra",
          "physics",
          "arduino",
        ],
        career: ["electrical", "circuits", "coding"],
      },
      "S3-S4": {
        studied: ["Basic Electrical Engineering", "Mathematics"],
        current: [
          "Electric Circuit Theory",
          "DC Machines and Transformers",
          "Electromagnetic Fields",
          "Analog Electronics",
          "Measurements & Instrumentation",
          "Synchronous & Induction Machines",
        ],
        upcoming: ["Power Systems", "Control Systems", "Power Electronics"],
        keywords: [
          "electrical machines",
          "transformers",
          "circuit theory",
          "analog electronics",
          "electromagnetic",
          "instrumentation",
          "measurements",
          "digital",
          "microcontroller",
        ],
        career: ["machines", "matlab", "instrumentation", "simulink"],
      },
      "S5-S6": {
        studied: ["Electric Circuits", "Electrical Machines", "Analog Electronics"],
        current: [
          "Power Electronics",
          "Control Systems",
          "Power Systems",
          "Renewable Energy Systems",
          "Microcontrollers",
          "Industrial Drives",
        ],
        upcoming: ["Protection & Switchgear", "High Voltage Engineering", "Smart Grid", "Electric Vehicles"],
        keywords: [
          "power electronics",
          "control systems",
          "power system",
          "renewable energy",
          "solar",
          "wind",
          "drives",
          "inverter",
          "converter",
          "microgrid",
          "electric vehicle",
        ],
        career: ["power electronics", "ev", "renewable", "control"],
      },
      "S7-S8": {
        studied: ["Power Systems", "Power Electronics", "Control Systems", "Machines"],
        current: [
          "Smart Grid",
          "High Voltage Engineering",
          "Protection & Switchgear",
          "Electric Vehicles",
          "Energy Management",
        ],
        upcoming: ["Grid Automation", "Industry & Research"],
        keywords: [
          "smart grid",
          "microgrid",
          "high voltage",
          "protection",
          "switchgear",
          "electric vehicle",
          "battery",
          "bms",
          "renewable",
          "facts",
          "hvdc",
          "power quality",
          "energy storage",
          "automation",
        ],
        career: ["smart grid", "ev", "bms", "power systems", "energy"],
      },
    },
  },
  ME: {
    label: "Mechanical Engineering",
    disciplines: [
      "Mechanical Engineering",
      "Aerospace Engineering",
      "Metallurgy and Material Science",
      "Design",
      "Robotics",
    ],
    semesters: {
      "S1-S2": {
        studied: ["Physics", "Engineering Mathematics"],
        current: ["Engineering Mechanics", "Engineering Graphics & CAD", "Basic Mechanical Workshop", "Python / C"],
        upcoming: ["Mechanics of Solids", "Engineering Thermodynamics", "Fluid Mechanics"],
        keywords: [
          "mechanics",
          "engineering graphics",
          "cad",
          "autocad",
          "python",
          "mathematics",
          "materials",
          "stat",
        ],
        career: ["cad", "design", "fundamentals"],
      },
      "S3-S4": {
        studied: ["Engineering Mechanics", "Engineering Graphics"],
        current: [
          "Engineering Thermodynamics",
          "Mechanics of Solids",
          "Fluid Mechanics",
          "Metallurgy & Materials Engineering",
          "Manufacturing Technology",
          "Kinematics of Machinery",
        ],
        upcoming: ["Dynamics of Machinery", "Design of Machine Elements", "Heat Transfer", "CAD/CAM"],
        keywords: [
          "thermodynamics",
          "fluid mechanics",
          "strength of materials",
          "mechanics of solids",
          "manufacturing",
          "machining",
          "casting",
          "welding",
          "metallurgy",
          "materials",
          "kinematics",
        ],
        career: ["manufacturing", "thermal", "solidworks", "materials"],
      },
      "S5-S6": {
        studied: ["Thermodynamics", "Fluid Mechanics", "Manufacturing", "Kinematics"],
        current: [
          "CAD/CAM",
          "Mechatronics",
          "Robotics",
          "Heat and Mass Transfer",
          "Dynamics of Machinery",
          "Design of Machine Elements",
          "Metrology",
        ],
        upcoming: ["Industrial Engineering", "Operations Research", "Finite Element Method", "CFD"],
        keywords: [
          "robotics",
          "mechatronics",
          "cad",
          "cam",
          "cnc",
          "additive manufacturing",
          "3d printing",
          "heat transfer",
          "machine design",
          "dynamics",
          "vibration",
          "automation",
          "plc",
          "finite element",
          "fem",
        ],
        career: ["robotics", "cad/cam", "mechatronics", "fem", "automation"],
      },
      "S7-S8": {
        studied: ["CAD/CAM", "Heat Transfer", "Machine Design", "Dynamics", "Mechatronics"],
        current: [
          "Industrial Engineering",
          "Operations Research",
          "Computational Fluid Dynamics (CFD)",
          "Refrigeration & Air Conditioning",
          "Industry 4.0",
        ],
        upcoming: ["Smart Manufacturing", "Product Design"],
        keywords: [
          "cfd",
          "computational fluid dynamics",
          "fea",
          "industry 4.0",
          "supply chain",
          "operations research",
          "six sigma",
          "quality",
          "robotics",
          "composite",
          "electric vehicle",
          "turbomachinery",
          "refrigeration",
          "hvac",
        ],
        career: ["cfd", "fea", "industry 4.0", "robotics", "operations"],
      },
    },
  },
  CE: {
    label: "Civil Engineering",
    disciplines: ["Civil Engineering", "Architecture and Planning", "Earth Sciences"],
    semesters: {
      "S1-S2": {
        studied: ["Engineering Mathematics", "Physics & Chemistry"],
        current: ["Engineering Mechanics", "Engineering Graphics", "Basic Civil Engineering", "Python / C"],
        upcoming: ["Surveying", "Mechanics of Solids", "Fluid Mechanics"],
        keywords: ["mechanics", "engineering graphics", "cad", "civil", "sustainability", "mathematics", "python"],
        career: ["cad", "fundamentals", "civil"],
      },
      "S3-S4": {
        studied: ["Engineering Mechanics", "Basic Civil Engineering"],
        current: [
          "Surveying & Geomatics",
          "Mechanics of Solids",
          "Fluid Mechanics",
          "Construction Technology & Management",
          "Structural Analysis",
          "Geotechnical Engineering",
        ],
        upcoming: ["Concrete Structures", "Steel Structures", "Environmental Engineering"],
        keywords: [
          "surveying",
          "gis",
          "remote sensing",
          "structural analysis",
          "strength of materials",
          "geotechnical",
          "soil mechanics",
          "construction",
          "concrete",
          "fluid mechanics",
          "hydraulics",
        ],
        career: ["surveying", "gis", "geotechnical", "construction"],
      },
      "S5-S6": {
        studied: ["Surveying", "Structural Analysis", "Geotechnical Engineering"],
        current: [
          "Design of Concrete Structures",
          "Design of Steel Structures",
          "Environmental Engineering",
          "Transportation Engineering",
          "Foundation Engineering",
        ],
        upcoming: ["Quantity Surveying", "Irrigation Engineering", "Structural Dynamics"],
        keywords: [
          "reinforced concrete",
          "steel structure",
          "structural engineering",
          "environmental engineering",
          "wastewater",
          "water treatment",
          "transportation",
          "highway",
          "pavement",
          "foundation",
          "bim",
          "construction management",
        ],
        career: ["structural", "bim", "environmental", "transportation"],
      },
      "S7-S8": {
        studied: ["Concrete & Steel Design", "Environmental", "Transportation", "Foundation"],
        current: [
          "Structural Dynamics",
          "Project Management",
          "Green Buildings",
          "Earthquake Engineering",
          "Irrigation",
        ],
        upcoming: ["Smart Infrastructure", "Sustainable Construction"],
        keywords: [
          "earthquake",
          "seismic",
          "structural dynamics",
          "project management",
          "green building",
          "sustainability",
          "bim",
          "bridge",
          "hydrology",
          "urban",
          "smart cities",
        ],
        career: ["bim", "project management", "earthquake", "sustainability"],
      },
    },
  },
  IT: {
    label: "Information Technology",
    disciplines: ["Computer Science and Engineering", "Mathematics", "Multidisciplinary"],
    semesters: {
      "S1-S2": {
        studied: ["Engineering Mathematics"],
        current: ["Python Programming", "C Programming", "Digital 101"],
        upcoming: ["Data Structures", "DBMS", "Web Technology"],
        keywords: ["python", "programming", "c programming", "web", "logic", "linux"],
        career: ["python", "coding"],
      },
      "S3-S4": {
        studied: ["Python", "C Programming"],
        current: ["Data Structures", "DBMS", "Operating Systems", "Java", "Computer Organization"],
        upcoming: ["Computer Networks", "Web Development", "Cloud Computing"],
        keywords: ["data structures", "dbms", "sql", "java", "operating systems", "algorithms", "web"],
        career: ["fullstack", "sql", "java"],
      },
      "S5-S6": {
        studied: ["DSA", "DBMS", "OS"],
        current: ["Computer Networks", "Software Engineering", "AI & ML", "Cybersecurity", "Web Application Development"],
        upcoming: ["Cloud Computing", "Big Data", "Mobile Computing"],
        keywords: ["computer networks", "cybersecurity", "cloud", "machine learning", "web", "cryptography", "software"],
        career: ["cloud", "cybersecurity", "ai", "web"],
      },
      "S7-S8": {
        studied: ["Networks", "AI/ML", "Software Engineering"],
        current: ["Cloud Computing", "Data Analytics", "Information Security", "DevOps"],
        upcoming: ["Enterprise Systems", "Research"],
        keywords: ["cloud", "devops", "security", "blockchain", "deep learning", "big data", "distributed"],
        career: ["cloud", "security", "devops", "data"],
      },
    },
  },
  AI_DS: {
    label: "Artificial Intelligence & Data Science",
    disciplines: ["Computer Science and Engineering", "Mathematics", "Multidisciplinary"],
    semesters: {
      "S1-S2": {
        studied: ["Linear Algebra", "Calculus"],
        current: ["Python Programming", "Probability & Statistics", "Problem Solving"],
        upcoming: ["Data Structures", "Databases", "Machine Learning Foundations"],
        keywords: ["python", "statistics", "probability", "linear algebra", "data science", "programming"],
        career: ["python", "math", "data"],
      },
      "S3-S4": {
        studied: ["Python", "Linear Algebra", "Statistics"],
        current: ["Data Structures", "DBMS", "Data Science with Python", "Discrete Mathematics", "Artificial Intelligence"],
        upcoming: ["Machine Learning", "Deep Learning", "Big Data Analytics"],
        keywords: ["python for data science", "data analytics", "dbms", "sql", "data structures", "artificial intelligence", "machine learning"],
        career: ["data science", "ml", "python"],
      },
      "S5-S6": {
        studied: ["Data Science", "DSA", "AI Foundations"],
        current: ["Machine Learning", "Deep Learning", "Natural Language Processing", "Big Data", "Computer Vision"],
        upcoming: ["Generative AI", "MLOps", "Reinforcement Learning"],
        keywords: ["machine learning", "deep learning", "neural networks", "nlp", "computer vision", "pattern recognition", "reinforcement learning"],
        career: ["deep learning", "nlp", "vision", "ml"],
      },
      "S7-S8": {
        studied: ["Machine Learning", "Deep Learning", "NLP"],
        current: ["Large Language Models", "MLOps", "Explainable AI", "Edge AI"],
        upcoming: ["AI Research", "Capstone Project"],
        keywords: ["llm", "generative ai", "deep learning", "transformers", "mlops", "cloud", "ethics", "ai"],
        career: ["genai", "mlops", "research"],
      },
    },
  },
  AE: {
    label: "Aerospace Engineering",
    disciplines: ["Aerospace Engineering", "Mechanical Engineering"],
    semesters: {
      "S1-S2": {
        studied: ["Physics", "Mathematics"],
        current: ["Engineering Mechanics", "CAD", "Programming"],
        upcoming: ["Aerodynamics", "Thermodynamics", "Flight Mechanics"],
        keywords: ["mechanics", "thermodynamics", "cad", "python", "aerospace"],
        career: ["aerospace", "cad"],
      },
      "S3-S4": {
        studied: ["Engineering Mechanics", "Calculus"],
        current: ["Aerodynamics", "Thermodynamics", "Fluid Mechanics", "Aerospace Structures"],
        upcoming: ["Propulsion", "Flight Mechanics", "Control Systems"],
        keywords: ["aerodynamics", "fluid mechanics", "thermodynamics", "gasdynamics", "flight", "structures"],
        career: ["aerodynamics", "propulsion"],
      },
      "S5-S6": {
        studied: ["Aerodynamics", "Flight Mechanics", "Structures"],
        current: ["Propulsion", "Aircraft Design", "Aircraft Control", "Computational Fluid Dynamics"],
        upcoming: ["Avionics", "Spacecraft Design", "UAV/Drones"],
        keywords: ["propulsion", "aircraft", "control", "cfd", "uav", "drone", "composite", "gas turbine"],
        career: ["uav", "aircraft", "cfd"],
      },
      "S7-S8": {
        studied: ["Aircraft Design", "Propulsion", "CFD"],
        current: ["Spacecraft Missions", "Avionics", "Autonomous Flight", "Hypersonic Flow"],
        upcoming: ["Space Systems", "Flight Research"],
        keywords: ["spacecraft", "launch vehicle", "avionics", "hypersonic", "autonomous", "rocket"],
        career: ["spacecraft", "avionics", "defense"],
      },
    },
  },
  CHE: {
    label: "Chemical Engineering",
    disciplines: ["Chemical Engineering", "Chemistry", "Biotechnology"],
    semesters: {
      "S1-S2": {
        studied: ["Chemistry", "Mathematics"],
        current: ["Chemical Process Calculations", "Python", "Thermodynamics Basics"],
        upcoming: ["Fluid Mechanics", "Heat Transfer", "Chemical Reaction Engineering"],
        keywords: ["chemistry", "stoichiometry", "thermodynamics", "python", "material balance"],
        career: ["process", "chemistry"],
      },
      "S3-S4": {
        studied: ["Process Calculations", "Chemistry"],
        current: ["Fluid Flow Operations", "Chemical Engineering Thermodynamics", "Heat Transfer", "Mechanical Operations"],
        upcoming: ["Mass Transfer", "Chemical Reaction Engineering", "Process Control"],
        keywords: ["chemical thermodynamics", "fluid", "heat transfer", "mass transfer", "transport phenomena"],
        career: ["process", "transport"],
      },
      "S5-S6": {
        studied: ["Thermodynamics", "Heat Transfer", "Fluid Operations"],
        current: ["Mass Transfer", "Chemical Reaction Engineering", "Process Dynamics & Control", "Equipment Design"],
        upcoming: ["Process Simulation", "Safety & Environmental Engineering"],
        keywords: ["reaction engineering", "mass transfer", "process control", "distillation", "catalysis", "polymer"],
        career: ["process control", "simulation", "catalysis"],
      },
      "S7-S8": {
        studied: ["Reaction Engineering", "Mass Transfer", "Process Control"],
        current: ["Process Safety", "Biochemical Engineering", "Hydrogen & Clean Fuels", "Optimization"],
        upcoming: ["Plant Design", "Sustainability"],
        keywords: ["process safety", "sustainability", "hydrogen", "electrochemical", "battery", "aspen", "optimization"],
        career: ["safety", "green energy", "plant design"],
      },
    },
  },
  BT: {
    label: "Biotechnology & Biomedical Engineering",
    disciplines: ["Biotechnology and Bioengineering", "Biological Sciences & Bioengineering", "Chemistry"],
    semesters: {
      "S1-S2": {
        studied: ["Biology", "Chemistry", "Mathematics"],
        current: ["Cell Biology", "Biochemistry", "Python for Life Sciences"],
        upcoming: ["Microbiology", "Genetics", "Bioprocess Principles"],
        keywords: ["biology", "biochemistry", "python", "statistics", "biomolecules"],
        career: ["bio", "coding"],
      },
      "S3-S4": {
        studied: ["Biochemistry", "Cell Biology"],
        current: ["Microbiology", "Molecular Biology", "Bioprocess Calculations", "Biomedical Signals"],
        upcoming: ["Bioinformatics", "Bioreactor Design", "Genetic Engineering"],
        keywords: ["microbiology", "molecular biology", "bioprocess", "genetics", "biomedical", "instrumentation"],
        career: ["biotech", "bioprocess"],
      },
      "S5-S6": {
        studied: ["Molecular Biology", "Microbiology", "Bioprocess"],
        current: ["Bioinformatics", "Immunology", "Downstream Processing", "Medical Imaging"],
        upcoming: ["Genomics", "Drug Design", "Tissue Engineering"],
        keywords: ["bioinformatics", "immunology", "genomics", "medical imaging", "biomaterials", "enzyme"],
        career: ["bioinformatics", "healthcare", "pharma"],
      },
      "S7-S8": {
        studied: ["Bioinformatics", "Downstream Processing", "Medical Devices"],
        current: ["Computational Biology", "Tissue Engineering", "AI in Healthcare", "Clinical Regulatory Affairs"],
        upcoming: ["Translational Research", "Biopharma"],
        keywords: ["computational biology", "ai in healthcare", "drug discovery", "tissue engineering", "biosensors", "regulatory"],
        career: ["ai healthcare", "biopharma", "research"],
      },
    },
  },
  EI: {
    label: "Electronics & Instrumentation Engineering",
    disciplines: ["Electrical, Electronics and Communications Engineering", "Instrumentation"],
    semesters: {
      "S1-S2": {
        studied: ["Physics", "Mathematics"],
        current: ["Basic Electronics", "C / Python", "Circuits"],
        upcoming: ["Sensors & Transducers", "Digital Electronics", "Signals"],
        keywords: ["electronics", "circuit", "python", "c programming", "sensors"],
        career: ["sensors", "coding"],
      },
      "S3-S4": {
        studied: ["Basic Electronics", "Circuits"],
        current: ["Sensors and Transducers", "Measurements & Instrumentation", "Digital Electronics", "Signals & Systems"],
        upcoming: ["Control Systems", "Process Control", "Microcontrollers"],
        keywords: ["sensors", "transducers", "instrumentation", "measurements", "embedded", "microcontroller", "signals"],
        career: ["instrumentation", "embedded"],
      },
      "S5-S6": {
        studied: ["Instrumentation", "Digital Electronics", "Signals"],
        current: ["Control Systems", "Process Control", "Industrial Automation", "PLC & SCADA"],
        upcoming: ["Biomedical Instrumentation", "Robotics", "IIoT"],
        keywords: ["control systems", "process control", "plc", "scada", "automation", "iot", "memS", "biosensors"],
        career: ["automation", "plc", "iiot"],
      },
      "S7-S8": {
        studied: ["Process Control", "Automation", "Microcontrollers"],
        current: ["Industrial IoT", "Smart Sensors", "Robotics & Control", "AI for Control"],
        upcoming: ["Industry 4.0", "Plant Automation"],
        keywords: ["iiot", "industry 4.0", "smart sensors", "robotics", "machine learning", "predictive maintenance"],
        career: ["iiot", "robotics", "automation"],
      },
    },
  },
  GENERAL: {
    label: "Engineering",
    disciplines: ["Multidisciplinary", "Engineering", "Computer Science and Engineering", "Management"],
    semesters: {
      "S1-S2": {
        studied: ["Mathematics", "Engineering Sciences"],
        current: ["Python Programming", "Engineering Graphics", "Basic Engineering"],
        upcoming: ["Core Engineering Foundations", "Data Analysis"],
        keywords: ["python", "programming", "mathematics", "engineering", "introduction", "fundamentals"],
        career: ["coding", "fundamentals"],
      },
      "S3-S4": {
        studied: ["First-year Foundations", "Programming"],
        current: ["Core Engineering", "Applied Mathematics", "Instrumentation & Design"],
        upcoming: ["Intermediate Engineering Electives"],
        keywords: ["design", "programming", "analysis", "electronics", "mechanics", "data"],
        career: ["engineering", "skills"],
      },
      "S5-S6": {
        studied: ["Core Engineering Subjects"],
        current: ["Specialized Electives", "Automation & AI Applications", "Project Design"],
        upcoming: ["Advanced Electives", "Industry Readiness"],
        keywords: ["machine learning", "iot", "automation", "design", "management", "simulation"],
        career: ["specialization", "industry"],
      },
      "S7-S8": {
        studied: ["Core & Specialized Electives"],
        current: ["Industry Systems", "Project Engineering", "Research Methodology"],
        upcoming: ["Career & Research"],
        keywords: ["research", "industry", "project", "management", "sustainability", "ai"],
        career: ["industry", "research"],
      },
    },
  },
};

export function getCurriculumContext(branchRaw: string, semester: number): CurriculumProfile {
  const branchCode = normalizeBranch(branchRaw);
  const sem = Math.max(1, Math.min(8, Math.round(semester || 1)));
  const band = semesterBand(sem);
  const def = branchCurriculum[branchCode];
  const semInfo = def.semesters[band];
  const difficultyTarget =
    band === "S1-S2"
      ? "Foundational"
      : band === "S3-S4"
        ? "Core"
        : band === "S5-S6"
          ? "Intermediate"
          : "Advanced";

  const extraBranchTokens =
    branchCode === "GENERAL"
      ? branchRaw
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length > 2)
      : [];

  return {
    branchCode,
    branchLabel: branchCode === "GENERAL" && branchRaw ? branchRaw : def.label,
    semester: sem,
    band,
    difficultyTarget,
    studiedSubjects: semInfo.studied,
    currentSubjects: semInfo.current,
    upcomingSubjects: semInfo.upcoming,
    coreKeywords: Array.from(new Set([...semInfo.keywords, ...extraBranchTokens])),
    disciplines: def.disciplines,
    careerTopics: semInfo.career,
    advancedPenaltyKeywords:
      sem <= 2
        ? ["advanced", "phd", "research frontiers", "microwave", "cmos analog", "optimal control", "quantum field"]
        : [],
  };
}
