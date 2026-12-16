// Fixed vocabulary of the sample school: classes, sections, subjects, teachers, fee heads.

export const MONTHS = [
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
    "Jan",
    "Feb",
    "Mar",
] as const;

export const CLASSES = [
    "Nursery",
    "LKG",
    "UKG",
    ...Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`),
];

export const SECTIONS = ["A", "B", "C"];

const PRE_PRIMARY = ["English", "Maths", "EVS", "Art", "Rhymes"];
const PRIMARY = ["English", "Hindi", "Maths", "EVS", "Computer", "Art"];
const MIDDLE = ["English", "Hindi", "Maths", "Science", "Social Science", "Sanskrit", "Computer"];
const SECONDARY = ["English", "Hindi", "Maths", "Science", "Social Science", "Computer"];
const SENIOR = ["English", "Physics", "Chemistry", "Maths", "Biology", "Accountancy", "Computer"];

/** The subjects a class studies (by its position in `CLASSES`). */
export function subjectsOfClass(classIndex: number): string[] {
    if (classIndex < 3) return PRE_PRIMARY;
    if (classIndex < 8) return PRIMARY; // Class 1-5
    if (classIndex < 11) return MIDDLE; // Class 6-8
    if (classIndex < 13) return SECONDARY; // Class 9-10
    return SENIOR; // Class 11-12
}

export const ALL_SUBJECTS = Array.from(
    new Set(CLASSES.flatMap((_, i) => subjectsOfClass(i))),
).sort();

export const FEE_TYPES = ["Tuition", "Transport", "Exam", "Activity"];

export const PAYMENT_MODES = ["Cash", "UPI", "Card", "Cheque", "Bank transfer"];

export const GENDERS = ["Boys", "Girls"];

export const STUDENT_STATUSES = ["Active", "Left", "Transferred"];

export const RISK_LEVELS = ["High", "Medium", "Low"];

export const ATT_BANDS = ["95% and above", "85-95%", "75-85%", "Below 75%"];

export const FEE_STATUSES = ["Paid", "Partial", "Unpaid"];

export const FIRST_NAMES = [
    "Aarav",
    "Aditi",
    "Advik",
    "Ananya",
    "Arjun",
    "Diya",
    "Ishaan",
    "Kabir",
    "Kavya",
    "Meera",
    "Mohit",
    "Navya",
    "Pari",
    "Rohan",
    "Saanvi",
    "Sara",
    "Veer",
    "Vihaan",
    "Zoya",
    "Aryan",
    "Ira",
    "Dev",
    "Myra",
    "Reyansh",
    "Tara",
    "Yash",
    "Anika",
    "Krish",
    "Nisha",
    "Rudra",
];

export const LAST_NAMES = [
    "Sharma",
    "Verma",
    "Gupta",
    "Singh",
    "Patel",
    "Mehta",
    "Iyer",
    "Khan",
    "Reddy",
    "Nair",
    "Joshi",
    "Kapoor",
    "Bose",
    "Menon",
    "Saxena",
    "Agarwal",
    "Chopra",
    "Das",
    "Jain",
    "Rao",
];

export const TEACHER_FIRST = [
    "Sunita",
    "Rajesh",
    "Neha",
    "Amit",
    "Pooja",
    "Vikram",
    "Anjali",
    "Sanjay",
    "Ritu",
    "Manoj",
    "Kiran",
    "Deepak",
];

// ---- departments, staff, income and expense vocabulary --------------------------------------

const DEPARTMENT_BY_SUBJECT: Record<string, string> = {
    English: "Languages",
    Hindi: "Languages",
    Sanskrit: "Languages",
    Rhymes: "Languages",
    Maths: "Mathematics",
    EVS: "Science",
    Science: "Science",
    Physics: "Science",
    Chemistry: "Science",
    Biology: "Science",
    "Social Science": "Humanities & Commerce",
    Accountancy: "Humanities & Commerce",
    Computer: "Computing",
    Art: "Arts",
};

export const departmentOf = (subject: string) => DEPARTMENT_BY_SUBJECT[subject] ?? "General";

export const NON_TEACHING_DEPARTMENTS = [
    "Administration",
    "Accounts",
    "Support staff",
    "Transport",
    "Library",
];

export const LEAVE_TYPES = ["Casual", "Sick", "Earned", "Unpaid"];

/** Money that comes in besides student fees (no records yet: sample data). */
export const OTHER_INCOME = [
    "Admission & registration",
    "Donations & grants",
    "Books & uniform sales",
    "Canteen",
    "Rent & events",
];

/** Running costs besides salaries (no records yet: sample data). */
export const EXPENSE_CATEGORIES = [
    "Utilities",
    "Maintenance",
    "Transport fuel",
    "Stationery & inventory",
    "Events",
    "Admin",
];

export const SALARY_TEACHING = "Salaries - teaching";
export const SALARY_NON_TEACHING = "Salaries - non-teaching";
