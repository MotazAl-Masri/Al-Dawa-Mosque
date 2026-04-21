const { createClient } = require("redis");

// إنشاء العميل (Client)
// بما أن Redis يعمل في Docker على نفس الجهاز، نستخدم localhost
const redisClient = createClient({
  url: "redis://localhost:6379",
});

// التعامل مع الأخطاء لضمان عدم توقف السيرفر
redisClient.on("error", (err) => console.error("❌ Redis Client Error:", err));

// وظيفة للاتصال بـ Redis
const connectRedis = async () => {
  try {
    if (!redisClient.isOpen) {
      await redisClient.connect();
      console.log("✅ Connected to Redis successfully");
    }
  } catch (err) {
    console.error("❌ Could not connect to Redis:", err);
  }
};

// تشغيل الاتصال فوراً عند استيراد الملف
connectRedis();

module.exports = redisClient;
