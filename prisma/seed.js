const prisma = require("../src/lib/prisma"); // تأكد أن المسار يؤدي لملفك السابق
const xlsx = require("xlsx");
const path = require("path");

async function main() {
  const filePath = path.resolve("data.xlsx");
  const workbook = xlsx.readFile(filePath);

  console.log("🚀 جاري بدء استيراد البيانات من ملف الإكسل...");

  for (const sheetName of workbook.SheetNames) {
    if (sheetName === "الأساتذة") continue;

    const sheet = workbook.Sheets[sheetName];
    const rows = xlsx.utils.sheet_to_json(sheet, { header: 1 });

    // استخراج اسم الأستاذ من أول سطر
    const titleLine = rows[0] ? rows[0][0] : null;
    if (!titleLine) continue;

    // تنظيف الاسم من الكلمات الزائدة
    const teacherName = titleLine
      .replace(/حلقة|سادس|خامس|رابع|ثالث|ثاني|أولى|ثانية|ثالثة|رابعة|صف/g, "")
      .trim();

    console.log(`👨‍🏫 جاري معالجة: ${teacherName}`);

    const teacher = await prisma.teacher.upsert({
      where: { name: teacherName },
      update: {},
      create: { name: teacherName },
    });

    // الطلاب يبدأون من السطر الرابع
    const studentRows = rows.slice(3);

    for (const row of studentRows) {
      const studentFirstName = row[1]; // العمود B
      const fatherName = row[2]; // العمود C

      if (studentFirstName && studentFirstName !== "الاسم") {
        const fullName = `${studentFirstName} ${fatherName || ""}`.trim();

        await prisma.student.create({
          data: {
            name: fullName,
            teacherId: teacher.id,
          },
        });
      }
    }
  }
  console.log("✅ تمت العملية بنجاح!");
}

main()
  .catch((e) => {
    console.error("❌ خطأ:");
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
