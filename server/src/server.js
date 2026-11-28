import "dotenv/config";
import mongoose from "mongoose";
import app from "./app.js";
import { expireOnlineReservations } from "./reservations.js";

const port = process.env.PORT || 5000;
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)
  throw new Error("JWT_SECRET must contain at least 32 characters");
if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required");
if (process.env.NODE_ENV === "production" && !process.env.CLIENT_URL)
  throw new Error(
    "CLIENT_URL must list allowed frontend origins in production",
  );
await mongoose.connect(process.env.MONGODB_URI);
let expirationCheckRunning = false;
const checkExpiredReservations = async () => {
  if (expirationCheckRunning) return;
  expirationCheckRunning = true;
  try {
    await expireOnlineReservations();
  } catch {
    process.stderr.write("Online reservation expiry check failed\n");
  } finally {
    expirationCheckRunning = false;
  }
};
await checkExpiredReservations();
setInterval(checkExpiredReservations, 60_000).unref();
app.listen(port, () =>
  process.stdout.write(`Virar Organics API listening on ${port}\n`),
);
