import dotenv from "dotenv";
import Path from "path";

dotenv.config({ path: Path.join(process.cwd(), ".env") });

export default {
  port: process.env.PORT,
  app_url: process.env.APP_URL,
  frontend_url: process.env.FRONTEND_URL,
  connection_string: process.env.DATABASE_URL,
  admin_email:process.env.ADMIN_EMAIL!,
  admin_password:process.env.ADMIN_PASSWORD!,
  bcrypt_salt_rounds: process.env.BCRYPT_SALT_ROUNDS!,
  jwt_access_secret: process.env.JWT_ACCESS_SECRET!,
  jwt_refresh_secret: process.env.JWT_REFRESH_SECRET!,
  jwt_access_expires_in: process.env.JWT_ACCESS_EXPIRES_IN!,
  jwt_refresh_expires_in: process.env.JWT_REFRESH_EXPIRES_IN!,
  stripe_api_key:process.env.STRIPE_API_KEY!,
   stripe_webhook_secret : process.env.STRIPE_WEBHOOK_SECRET!
};
