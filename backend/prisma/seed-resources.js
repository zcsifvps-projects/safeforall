// Seeds BEKA's Resources list with verified services in Zambia. Safe to run again: it updates by name.
// Run:  npm run db:seed:resources
// Admins can edit or add entries from the web console afterwards.
//
// Sources checked in November 2026: UNICEF Zambia and Lifeline International (933 and 116 lines),
// MTN Zambia's public emergency directory (991, 999), UNFPA Zambia (Victim Support Unit desks,
// YWCA shelter), UK Government guidance (about 60 hospital One-Stop Centres), Legal Aid Board
// publications (address and phones), UN and World Vision reports (Ng'ombe and UTH One-Stop Centres).
// Numbers that two sources gave differently are listed together, so the caller can try both.
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const RESOURCES = [
  {
    name: "Lifeline Zambia 933 (GBV helpline)", type: "counseling", district: "National",
    phone: "933", operating_hours: "24 hours, every day, toll-free",
    description: "Free, confidential counselling by phone for anyone affected by gender-based violence, run by Lifeline/Childline Zambia. Counsellors listen, give guidance and refer you to police, health and legal services.",
  },
  {
    name: "Childline Zambia 116 (child helpline)", type: "child_protection", district: "National",
    phone: "116", operating_hours: "24 hours, every day, toll-free",
    description: "Free helpline for children and anyone worried about a child who is being abused, neglected or exploited. Run by Lifeline/Childline Zambia.",
  },
  {
    name: "Zambia Police emergency and Victim Support Unit (VSU)", type: "vsu", district: "National",
    phone: "991, 0211-220006", operating_hours: "Emergency line 991 is free to call",
    description: "Call 991 for police help. Every police station has a Victim Support Unit and Gender Desk where you can report violence, ask for a case to be opened and be referred for medical care and counselling.",
  },
  {
    name: "National emergency lines", type: "emergency_response", district: "National",
    phone: "991, 999", operating_hours: "Free to call",
    description: "Use these when someone is in immediate danger and needs police or an ambulance.",
  },
  {
    name: "University Teaching Hospital One-Stop Centre", type: "osc", district: "Lusaka", province: "Lusaka",
    address: "University Teaching Hospital, Nationalist Road, Lusaka",
    description: "A hospital-based centre where survivors of sexual and gender-based violence, including children, can get medical care, counselling, and police and legal support in one place. Go as soon as you can, ideally within 72 hours of a sexual assault, to reduce the risk of HIV and pregnancy.",
  },
  {
    name: "Ng'ombe One-Stop Centre", type: "osc", district: "Lusaka", province: "Lusaka",
    address: "Ng'ombe Clinic, Ng'ombe, Lusaka",
    description: "A One-Stop Centre for survivors of gender-based violence, based at Ng'ombe Clinic, bringing health, police, counselling and legal support together.",
  },
  {
    name: "One-Stop Centres in hospitals across Zambia", type: "osc", district: "National",
    description: "There are around 60 One-Stop Centres in hospitals around the country. Ask for the One-Stop Centre or the Gender-Based Violence desk at your nearest hospital. Village-led One-Stop Centres also operate in some chiefdoms.",
  },
  {
    name: "YWCA Zambia shelter (Laweni House)", type: "shelter", district: "Lusaka", province: "Lusaka",
    address: "YWCA, Nationalist Road, opposite the UTH mortuary, Lusaka",
    phone: "+260 211 254751, +260 211 255204",
    description: "A safe place for women and children escaping violence, with counselling, information and referrals. Two published numbers are listed, so try the other if one does not answer.",
  },
  {
    name: "Legal Aid Board", type: "legal_aid", district: "Lusaka", province: "Lusaka",
    address: "New Kent Building, Haile Selassie Avenue, Lusaka",
    phone: "+260 211 256453, +260 211 256454",
    description: "Government legal aid for people who cannot afford a lawyer. Ask about legal advice, representation in court and help with protection orders.",
  },
  {
    name: "National Legal Aid Clinic for Women (NLACW)", type: "legal_aid", district: "Lusaka", province: "Lusaka",
    address: "110A/150 Musonda Ngosa Road, Villa Elizabetha, Lusaka",
    phone: "+260 975 966503",
    description: "Free legal advice, assistance and mediation for women and children who are vulnerable or cannot afford a lawyer.",
  },
  {
    name: "Legal Resources Foundation", type: "legal_aid", district: "Lusaka", province: "Lusaka",
    address: "16th Floor, Indeco House, Buteko Place, Cairo Road, Lusaka",
    phone: "+260 211 221263",
    description: "A non-profit that provides free legal aid to people who cannot afford it.",
  },
];

async function main() {
  let created = 0, updated = 0;
  for (const r of RESOURCES) {
    const data = { is_active: true, is_free: true, created_by: "seed", languages: ["English"], ...r };
    const existing = await prisma.resource.findFirst({ where: { name: r.name } });
    if (existing) { await prisma.resource.update({ where: { id: existing.id }, data }); updated++; }
    else { await prisma.resource.create({ data }); created++; }
  }
  console.log(`Resources: ${created} added, ${updated} updated (${RESOURCES.length} total).`);
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
