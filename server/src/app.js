import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import Razorpay from "razorpay";
import { z } from "zod";
import {
  User,
  Product,
  Order,
  Lead,
  Payment,
  PaymentEvent,
  Session,
} from "./models.js";
import {
  businessDayStart,
  businessDayEnd,
  businessMonthStart,
  parseBusinessDate,
} from "./businessTime.js";
import { releaseOrderReservation } from "./reservations.js";
import { normalizeRole } from "./roles.js";

const app = express();
const hasRazorpayTestKeys = () =>
  Boolean(
    process.env.RAZORPAY_KEY_ID?.startsWith("rzp_test_") &&
    process.env.RAZORPAY_KEY_SECRET,
  );
const genericCatalogImage =
  "https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=800&q=85";
const catalogImages = {
  "a2-cow-ghee": "/images/products/a2-cow-ghee.jpg",
  "cold-pressed-coconut-oil": "/images/products/cold-pressed-coconut-oil.jpg",
  "cold-pressed-groundnut-oil":
    "/images/products/cold-pressed-groundnut-oil.jpg",
  "farm-fresh-green-moong": "/images/products/farm-fresh-green-moong.jpg",
  "organic-jaggery": "/images/products/organic-jaggery.jpg",
  "organic-turmeric-powder": "/images/products/organic-turmeric-powder.jpg",
  "ragi-flour": "/images/products/ragi-flour.jpg",
  "raw-cashews": "/images/products/raw-cashews.jpg",
  "raw-forest-honey": "/images/products/raw-forest-honey.jpg",
  "red-rice": "/images/products/red-rice.jpg",
};
const imageForProduct = (product) => {
  const savedImage = product.images?.[0];
  if (savedImage && savedImage !== genericCatalogImage) return savedImage;
  return catalogImages[product.slug] || savedImage || "";
};
app.use(helmet());
const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin))
        return callback(null, true);
      callback(
        Object.assign(new Error("Origin is not allowed"), { status: 403 }),
      );
    },
    credentials: true,
  }),
);
app.post(
  "/api/webhooks/razorpay",
  express.raw({ type: "application/json", limit: "1mb" }),
  async (req, res, next) => {
    try {
      if (!process.env.RAZORPAY_WEBHOOK_SECRET)
        return res
          .status(503)
          .json({ message: "Webhook verification is not configured" });
      const signature = req.headers["x-razorpay-signature"];
      const expected = crypto
        .createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET)
        .update(req.body)
        .digest("hex");
      if (
        !signature ||
        Buffer.byteLength(signature) !== Buffer.byteLength(expected) ||
        !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
      )
        return res.status(400).json({ message: "Invalid webhook signature" });
      const payload = JSON.parse(req.body.toString());
      const eventId = req.headers["x-razorpay-event-id"];
      if (!eventId)
        return res.status(400).json({ message: "Missing event ID" });
      const session = await mongoose.startSession();
      const entity = payload.payload?.payment?.entity;
      try {
        await session.withTransaction(async () => {
          let event = await PaymentEvent.findOne({
            providerEventId: eventId,
          }).session(session);
          if (event?.processingStatus === "processed") return;
          if (!event)
            [event] = await PaymentEvent.create(
              [
                {
                  providerEventId: eventId,
                  eventType: payload.event,
                  payload,
                  processingStatus: "received",
                },
              ],
              { session },
            );
          if (
            entity &&
            ["payment.captured", "payment.failed"].includes(payload.event)
          ) {
            const payment = await Payment.findOne({
              providerOrderId: entity.order_id,
            }).session(session);
            if (payment) {
              const order = await Order.findById(payment.order).session(
                session,
              );
              const amountMatches =
                Number(entity.amount) === Math.round(payment.amount * 100) &&
                entity.currency === payment.currency;
              if (
                payload.event === "payment.captured" &&
                amountMatches &&
                payment.status === "created" &&
                order?.paymentMethod === "razorpay" &&
                order.paymentStatus === "unpaid" &&
                order.reservationStatus === "reserved" &&
                order.orderStatus === "pending"
              ) {
                payment.status = "paid";
                payment.providerPaymentId = entity.id;
                await payment.save({ session });
                order.paymentStatus = "paid";
                order.paidAt = new Date();
                order.orderStatus = "paid";
                order.reservationStatus = "fulfilled";
                order.reservationExpiresAt = undefined;
                order.statusHistory.push({
                  status: "paid",
                  note: "Payment captured by Razorpay webhook",
                });
                await order.save({ session });
              } else if (
                payload.event === "payment.failed" &&
                payment.status === "created"
              ) {
                payment.status = "failed";
                payment.providerPaymentId = entity.id;
                await payment.save({ session });
                if (
                  order?.paymentStatus === "unpaid" &&
                  order.reservationStatus === "reserved" &&
                  !order.stockRestored
                ) {
                  order.paymentStatus = "failed";
                  await releaseOrderReservation(
                    order,
                    session,
                    "Razorpay reported payment failure",
                  );
                }
              } else if (
                payload.event === "payment.captured" &&
                payment.status !== "paid"
              ) {
                payment.status = "review";
                payment.providerPaymentId = entity.id;
                await payment.save({ session });
              }
            }
          }
          event.processingStatus = "processed";
          event.processedAt = new Date();
          await event.save({ session });
        });
      } catch (error) {
        if (
          error.code === 11000 &&
          (await PaymentEvent.exists({
            providerEventId: eventId,
            processingStatus: "processed",
          }))
        )
          return res.json({ received: true });
        throw error;
      } finally {
        await session.endSession();
      }
      res.json({ received: true });
    } catch (error) {
      next(error);
    }
  },
);
app.use(express.json({ limit: "1mb" }));
app.use("/api", (req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const cookies = parseCookies(req.headers.cookie);
  if (!cookies.vo_access && !cookies.vo_refresh) return next();
  const cookieToken = cookies.vo_csrf || "";
  const headerToken = req.headers["x-csrf-token"] || "";
  if (
    !cookieToken ||
    Buffer.byteLength(cookieToken) !== Buffer.byteLength(headerToken) ||
    !crypto.timingSafeEqual(Buffer.from(cookieToken), Buffer.from(headerToken))
  )
    return res
      .status(403)
      .json({
        message:
          "Your session security check failed. Refresh the page and try again.",
      });
  next();
});
app.use(
  "/api",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  }),
);
app.use(
  "/api/auth/login",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: {
      message:
        "Too many sign-in attempts. Please wait a few minutes and try again.",
    },
  }),
);
app.get("/api/health", (_req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res
    .status(connected ? 200 : 503)
    .json({
      status: connected ? "ok" : "unavailable",
      database: connected ? "connected" : "disconnected",
    });
});

function parseCookies(header = "") {
  return Object.fromEntries(
    header
      .split(";")
      .map((part) => part.trim().split(/=(.*)/s).slice(0, 2))
      .filter(([name, value]) => name && value !== undefined)
      .map(([name, value]) => {
        try {
          return [name, decodeURIComponent(value)];
        } catch {
          return [name, ""];
        }
      }),
  );
}

const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  path: "/",
});
const refreshExpiry = () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
async function issueSession(user, res) {
  const role = normalizeRole(user.role);
  if (!role)
    throw Object.assign(new Error("This account has an unsupported role"), {
      status: 403,
    });
  if (user.role !== role) {
    await User.updateOne({ _id: user._id, role: user.role }, { $set: { role } });
    user.role = role;
  }
  const refreshToken = crypto.randomBytes(48).toString("base64url");
  const refreshTokenHash = crypto
    .createHash("sha256")
    .update(refreshToken)
    .digest("hex");
  const session = await Session.create({
    user: user._id,
    refreshTokenHash,
    expiresAt: refreshExpiry(),
  });
  const accessToken = jwt.sign(
    { sub: user._id.toString(), sid: session._id.toString(), role },
    process.env.JWT_SECRET,
    { expiresIn: "15m" },
  );
  const csrfToken = crypto.randomBytes(32).toString("base64url");
  res.cookie("vo_access", accessToken, {
    ...cookieOptions(),
    maxAge: 15 * 60 * 1000,
  });
  res.cookie("vo_refresh", refreshToken, {
    ...cookieOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  res.cookie("vo_csrf", csrfToken, {
    ...cookieOptions(),
    httpOnly: false,
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  return {
    user: { id: user._id, name: user.name, email: user.email, role },
  };
}

const fail = (res, status, message) => res.status(status).json({ message });
const auth = async (req, res, next) => {
  const token =
    parseCookies(req.headers.cookie).vo_access ||
    req.headers.authorization?.replace(/^Bearer\s+/i, "");
  if (!token) return fail(res, 401, "Authentication required");
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return fail(res, 401, "Invalid or expired token");
  }
  try {
    if (
      !decoded.sid ||
      !(await Session.exists({
        _id: decoded.sid,
        user: decoded.sub,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      }))
    )
      return fail(res, 401, "Session expired. Please sign in again.");
    req.user = await User.findById(decoded.sub).select("-passwordHash");
    if (!req.user) return fail(res, 401, "Invalid session");
    const role = normalizeRole(req.user.role);
    if (!role) return fail(res, 403, "This account has an unsupported role");
    if (req.user.role !== role) {
      await User.updateOne(
        { _id: req.user._id, role: req.user.role },
        { $set: { role } },
      );
      req.user.role = role;
    }
    next();
  } catch (error) {
    next(error);
  }
};
const rejectSalesCatalogAccess = async (req, res, next) => {
  const token =
    parseCookies(req.headers.cookie).vo_access ||
    req.headers.authorization?.replace(/^Bearer\s+/i, "");
  if (!token) return next();
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.sub).select("role");
    if (normalizeRole(user?.role) === "sales")
      return fail(res, 403, "Sales accounts are limited to CRM tools");
  } catch {}
  next();
};
const roles =
  (...allowed) =>
  (req, res, next) =>
    allowed.includes(req.user.role)
      ? next()
      : fail(res, 403, "Insufficient permissions");
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

app.post(
  "/api/auth/register",
  wrap(async (req, res) => {
    const data = z
      .object({
        name: z.string().trim().min(2).max(80),
        email: z.string().trim().email(),
        phone: z
          .string()
          .trim()
          .regex(/^\+?[\d\s()-]{7,20}$/)
          .optional(),
        password: z.string().min(8).max(100),
      })
      .strict()
      .parse(req.body);
    if (await User.exists({ email: data.email.toLowerCase() }))
      return res
        .status(409)
        .json({
          code: "ACCOUNT_EXISTS",
          message: "An account already uses this email. Sign in instead.",
        });
    const user = await User.create({
      name: data.name,
      email: data.email.toLowerCase(),
      phone: data.phone || "",
      passwordHash: await bcrypt.hash(data.password, 12),
      role: "customer",
    });
    res.status(201).json(await issueSession(user, res));
  }),
);
app.post(
  "/api/auth/login",
  wrap(async (req, res) => {
    const data = z
      .object({
        email: z.string().trim().email(),
        password: z.string().min(1).max(100),
        accountType: z.enum(["customer", "admin", "sales"]).optional(),
      })
      .strict()
      .parse(req.body);
    const user = await User.findOne({ email: data.email.toLowerCase() });
    if (!user)
      return res
        .status(404)
        .json({
          code: "ACCOUNT_NOT_FOUND",
          message:
            "We couldn’t find an account with that email. Create an account to get started.",
        });
    if (!(await bcrypt.compare(data.password, user.passwordHash)))
      return res
        .status(401)
        .json({
          code: "INVALID_CREDENTIALS",
          message: "Invalid email or password. Please check your details and try again.",
        });
    const accountRole = normalizeRole(user.role);
    if (!accountRole)
      return fail(res, 403, "This account has an unsupported role");
    if (data.accountType && data.accountType !== accountRole) {
      return res.status(401).json({
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password. Please check your details and try again.",
      });
    }
    res.json(await issueSession(user, res));
  }),
);
app.post(
  "/api/auth/refresh",
  wrap(async (req, res) => {
    const refreshToken = parseCookies(req.headers.cookie).vo_refresh;
    if (!refreshToken)
      return fail(res, 401, "Session expired. Please sign in again.");
    const currentHash = crypto
      .createHash("sha256")
      .update(refreshToken)
      .digest("hex");
    const nextToken = crypto.randomBytes(48).toString("base64url");
    const nextHash = crypto
      .createHash("sha256")
      .update(nextToken)
      .digest("hex");
    const session = await Session.findOneAndUpdate(
      {
        refreshTokenHash: currentHash,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      },
      { $set: { refreshTokenHash: nextHash, expiresAt: refreshExpiry() } },
      { new: true },
    );
    if (!session)
      return fail(res, 401, "Session expired. Please sign in again.");
    const user = await User.findById(session.user);
    if (!user) return fail(res, 401, "Session expired. Please sign in again.");
    const role = normalizeRole(user.role);
    if (!role) return fail(res, 403, "This account has an unsupported role");
    if (user.role !== role) {
      await User.updateOne({ _id: user._id, role: user.role }, { $set: { role } });
      user.role = role;
    }
    const accessToken = jwt.sign(
      {
        sub: user._id.toString(),
        sid: session._id.toString(),
        role,
      },
      process.env.JWT_SECRET,
      { expiresIn: "15m" },
    );
    const csrfToken = crypto.randomBytes(32).toString("base64url");
    res.cookie("vo_access", accessToken, {
      ...cookieOptions(),
      maxAge: 15 * 60 * 1000,
    });
    res.cookie("vo_refresh", nextToken, {
      ...cookieOptions(),
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.cookie("vo_csrf", csrfToken, {
      ...cookieOptions(),
      httpOnly: false,
      sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.json({
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role,
      },
    });
  }),
);
app.post(
  "/api/auth/logout",
  wrap(async (req, res) => {
    const refreshToken = parseCookies(req.headers.cookie).vo_refresh;
    if (refreshToken) {
      const refreshTokenHash = crypto
        .createHash("sha256")
        .update(refreshToken)
        .digest("hex");
      await Session.updateOne(
        { refreshTokenHash, revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
    }
    for (const name of ["vo_access", "vo_refresh", "vo_csrf"])
      res.clearCookie(name, {
        ...cookieOptions(),
        httpOnly: name !== "vo_csrf",
      });
    res.json({ loggedOut: true });
  }),
);
app.get("/api/auth/me", auth, (req, res) => res.json({ user: req.user }));

app.get(
  "/api/categories",
  rejectSalesCatalogAccess,
  wrap(async (_req, res) =>
    res.json(await Product.distinct("category", { isActive: true })),
  ),
);
app.get(
  "/api/admin/categories",
  auth,
  roles("admin"),
  wrap(async (_req, res) => res.json(await Product.distinct("category"))),
);
app.get(
  "/api/products",
  rejectSalesCatalogAccess,
  wrap(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(48, Math.max(1, Number(req.query.limit) || 24));
    const filter = { isActive: true };
    if (req.query.category) filter.category = req.query.category;
    if (req.query.search)
      filter.name = {
        $regex: String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        $options: "i",
      };
    const [products, total] = await Promise.all([
      Product.find(filter)
        .sort({ name: 1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Product.countDocuments(filter),
    ]);
    res.json({ products, total, page, pages: Math.ceil(total / limit) });
  }),
);
app.get(
  "/api/admin/products",
  auth,
  roles("admin"),
  wrap(async (req, res) => {
    const query = z
      .object({
        search: z.string().max(100).optional(),
        category: z.string().max(80).optional(),
        active: z.enum(["true", "false", "all"]).optional(),
      })
      .parse(req.query);
    const filter = {};
    if (query.active === "true") filter.isActive = true;
    if (query.active === "false") filter.isActive = false;
    if (query.category) filter.category = query.category;
    if (query.search)
      filter.name = {
        $regex: query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        $options: "i",
      };
    res.json(await Product.find(filter).sort({ name: 1 }));
  }),
);
app.get(
  "/api/products/:id",
  rejectSalesCatalogAccess,
  wrap(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id))
      return fail(res, 400, "Product ID is invalid");
    const product = await Product.findOne({
      _id: req.params.id,
      isActive: true,
    });
    return product ? res.json(product) : fail(res, 404, "Product not found");
  }),
);
const productInput = z
  .object({
    name: z.string().trim().min(2).max(120),
    description: z.string().max(5000).default(""),
    category: z.string().trim().min(1).max(80),
    price: z.number().finite().positive(),
    stock: z.number().int().min(0),
    images: z.array(z.string().url().max(2000)).max(10).default([]),
    isActive: z.boolean().default(true),
  })
  .strict();
const slugify = (value) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
app.post(
  "/api/products",
  auth,
  roles("admin"),
  wrap(async (req, res) => {
    const data = productInput.parse(req.body);
    res
      .status(201)
      .json(await Product.create({ ...data, slug: slugify(data.name) }));
  }),
);
app.patch(
  "/api/products/:id",
  auth,
  roles("admin"),
  wrap(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id))
      return fail(res, 400, "Product ID is invalid");
    const changes = productInput
      .partial()
      .strict()
      .refine(
        (data) => Object.keys(data).length > 0,
        "Provide at least one product field to update",
      )
      .parse(req.body);
    if (changes.name) changes.slug = slugify(changes.name);
    const product = await Product.findByIdAndUpdate(req.params.id, changes, {
      new: true,
      runValidators: true,
    });
    product ? res.json(product) : fail(res, 404, "Product not found");
  }),
);
app.post(
  "/api/products/:id/restock",
  auth,
  roles("admin"),
  wrap(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id))
      return fail(res, 400, "Product ID is invalid");
    const { quantity } = z
      .object({ quantity: z.number().int().min(1).max(1000000) })
      .strict()
      .parse(req.body);
    const product = await Product.findOneAndUpdate(
      { _id: req.params.id, stock: { $gte: 0 } },
      { $inc: { stock: quantity } },
      { new: true, runValidators: true },
    );
    if (!product) {
      if (!(await Product.exists({ _id: req.params.id })))
        return fail(res, 404, "Product not found");
      return fail(res, 409, "This product has an invalid stock value");
    }
    res.json(product);
  }),
);
app.delete(
  "/api/products/:id",
  auth,
  roles("admin"),
  wrap(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id))
      return fail(res, 400, "Product ID is invalid");
    const product = await Product.findByIdAndUpdate(
      req.params.id,
      { isActive: false },
      { new: true },
    );
    product ? res.json(product) : fail(res, 404, "Product not found");
  }),
);

app.post(
  "/api/leads",
  wrap(async (req, res) => {
    const data = z
      .object({
        name: z.string().trim().min(2).max(100),
        phone: z
          .string()
          .trim()
          .regex(/^\+?[\d\s()-]{7,20}$/),
        email: z.string().trim().email().optional().or(z.literal("")),
        product: z.string().trim().max(120).optional(),
        quantity: z.number().int().min(1).max(100000),
        message: z.string().trim().max(2000).optional(),
      })
      .strict()
      .parse(req.body);
    res.status(201).json(await Lead.create(data));
  }),
);
app.get(
  "/api/leads",
  auth,
  roles("admin", "sales"),
  wrap(async (req, res) => {
    const query = z
      .object({
        status: z.enum(["new", "contacted", "converted", "lost"]).optional(),
        search: z.string().max(100).optional(),
      })
      .parse(req.query);
    const filter = {};
    if (query.status) filter.status = query.status;
    if (query.search) {
      const safeSearch = query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$and = [
        ...(filter.$and || []),
        {
          $or: ["name", "phone", "email", "product"].map((field) => ({
            [field]: { $regex: safeSearch, $options: "i" },
          })),
        },
      ];
    }
    if (req.user.role === "sales")
      filter.$and = [
        ...(filter.$and || []),
        { $or: [{ assignedTo: req.user._id }, { assignedTo: null }] },
      ];
    res.json(
      await Lead.find(filter)
        .populate("assignedTo", "name email")
        .sort({ createdAt: -1 }),
    );
  }),
);
app.get(
  "/api/admin/sales-users",
  auth,
  roles("admin"),
  wrap(async (_req, res) =>
    res.json(
      await User.find({ role: "sales" }).select("name email").sort({ name: 1 }),
    ),
  ),
);
app.get(
  "/api/leads/follow-ups",
  auth,
  roles("admin", "sales"),
  wrap(async (req, res) => {
    const now = new Date();
    const start = businessDayStart(now);
    const end = businessDayEnd(now);
    const base =
      req.user.role === "sales"
        ? { $or: [{ assignedTo: req.user._id }, { assignedTo: null }] }
        : {};
    const activeStatuses = { status: { $in: ["new", "contacted"] } };
    const [today, overdue, upcoming] = await Promise.all([
      Lead.find({
        ...base,
        ...activeStatuses,
        followUpDate: { $gte: start, $lt: end },
      }).sort({ followUpDate: 1 }),
      Lead.find({
        ...base,
        ...activeStatuses,
        followUpDate: { $lt: start },
      }).sort({ followUpDate: 1 }),
      Lead.find({ ...base, ...activeStatuses, followUpDate: { $gte: end } })
        .sort({ followUpDate: 1 })
        .limit(20),
    ]);
    res.json({ today, overdue, upcoming });
  }),
);
app.get(
  "/api/leads/:id",
  auth,
  roles("admin", "sales"),
  wrap(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id))
      return fail(res, 400, "Lead ID is invalid");
    const lead = await Lead.findById(req.params.id)
      .populate("assignedTo", "name email")
      .populate("notes.author", "name email")
      .populate("activity.author", "name email");
    if (!lead) return fail(res, 404, "Lead not found");
    if (
      req.user.role === "sales" &&
      lead.assignedTo &&
      String(lead.assignedTo._id) !== String(req.user._id)
    )
      return fail(res, 403, "Lead is assigned to another executive");
    res.json(lead);
  }),
);
app.patch(
  "/api/leads/:id",
  auth,
  roles("admin", "sales"),
  wrap(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id))
      return fail(res, 400, "Lead ID is invalid");
    const input = z
      .object({
        status: z.enum(["new", "contacted", "converted", "lost"]).optional(),
        followUpDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
        assignedTo: z
          .string()
          .regex(/^[a-f\d]{24}$/i)
          .nullable()
          .optional(),
      })
      .strict()
      .parse(req.body);
    const lead = await Lead.findById(req.params.id);
    if (!lead) return fail(res, 404, "Lead not found");
    if (
      req.user.role === "sales" &&
      lead.assignedTo &&
      String(lead.assignedTo) !== String(req.user._id)
    )
      return fail(res, 403, "Lead is assigned to another executive");
    const transitions = {
      new: ["contacted", "lost"],
      contacted: ["converted", "lost"],
      converted: [],
      lost: [],
    };
    if (
      input.status &&
      input.status !== lead.status &&
      !transitions[lead.status].includes(input.status)
    )
      return fail(
        res,
        409,
        `A lead in ${lead.status} status cannot move to ${input.status}`,
      );
    if (input.status && input.status !== lead.status) {
      lead.activity.push({
        action: "status_changed",
        detail: `${lead.status} → ${input.status}`,
        author: req.user._id,
      });
      lead.status = input.status;
    }
    if (Object.hasOwn(input, "followUpDate")) {
      const followUpDate = parseBusinessDate(input.followUpDate);
      if (String(lead.followUpDate || "") !== String(followUpDate || ""))
        lead.activity.push({
          action: "follow_up_changed",
          detail: followUpDate
            ? `Follow-up scheduled for ${input.followUpDate}`
            : "Follow-up date cleared",
          author: req.user._id,
        });
      lead.followUpDate = followUpDate;
    }
    if (req.user.role === "admin" && Object.hasOwn(input, "assignedTo")) {
      const executive = input.assignedTo
        ? await User.findOne({ _id: input.assignedTo, role: "sales" })
        : null;
      if (input.assignedTo && !executive)
        return fail(res, 400, "Choose a valid sales executive");
      lead.assignedTo = executive?._id || null;
      lead.activity.push({
        action: "assigned",
        detail: executive
          ? `Assigned to ${executive.name}`
          : "Assignment cleared",
        author: req.user._id,
      });
    } else if (req.user.role === "sales" && !lead.assignedTo) {
      lead.assignedTo = req.user._id;
      lead.activity.push({
        action: "assigned",
        detail: `Claimed by ${req.user.name}`,
        author: req.user._id,
      });
    }
    await lead.save();
    res.json(lead);
  }),
);
app.post(
  "/api/leads/:id/notes",
  auth,
  roles("admin", "sales"),
  wrap(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id))
      return fail(res, 400, "Lead ID is invalid");
    const { body } = z
      .object({ body: z.string().min(1).max(2000) })
      .parse(req.body);
    const lead = await Lead.findById(req.params.id);
    if (!lead) return fail(res, 404, "Lead not found");
    if (
      req.user.role === "sales" &&
      lead.assignedTo &&
      String(lead.assignedTo) !== String(req.user._id)
    )
      return fail(res, 403, "Lead is assigned to another executive");
    lead.notes.push({ body, author: req.user._id });
    await lead.save();
    res.status(201).json(lead);
  }),
);

app.get(
  "/api/orders/mine",
  auth,
  roles("customer"),
  wrap(async (req, res) =>
    res.json(
      await Order.find({ customer: req.user._id }).sort({ createdAt: -1 }),
    ),
  ),
);
app.post(
  "/api/payments/verify",
  auth,
  roles("customer"),
  wrap(async (req, res) => {
    if (!hasRazorpayTestKeys())
      return fail(res, 503, "Razorpay test credentials are not configured");
    const data = z
      .object({
        razorpay_order_id: z.string().min(1),
        razorpay_payment_id: z.string().min(1),
        razorpay_signature: z.string().min(1),
        orderId: z.string().regex(/^[a-f\d]{24}$/i),
      })
      .strict()
      .parse(req.body);
    const payment = await Payment.findOne({
      providerOrderId: data.razorpay_order_id,
      order: data.orderId,
    }).populate("order");
    if (!payment || String(payment.order.customer) !== String(req.user._id))
      return fail(res, 404, "Payment not found");
    const expected = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(`${data.razorpay_order_id}|${data.razorpay_payment_id}`)
      .digest("hex");
    if (
      Buffer.byteLength(expected) !==
        Buffer.byteLength(data.razorpay_signature) ||
      !crypto.timingSafeEqual(
        Buffer.from(expected),
        Buffer.from(data.razorpay_signature),
      )
    )
      return fail(res, 400, "Invalid payment signature");
    if (
      payment.status === "paid" &&
      payment.providerPaymentId === data.razorpay_payment_id
    )
      return res.json({ verified: true });
    const session = await mongoose.startSession();
    let reconciliationRequired = false;
    try {
      await session.withTransaction(async () => {
        const currentPayment = await Payment.findById(payment._id).session(
          session,
        );
        const order = await Order.findOne({
          _id: data.orderId,
          customer: req.user._id,
        }).session(session);
        if (!currentPayment || !order)
          throw Object.assign(new Error("Order payment could not be located"), {
            status: 404,
          });
        if (
          currentPayment.status === "paid" &&
          currentPayment.providerPaymentId === data.razorpay_payment_id
        )
          return;
        if (
          currentPayment.status !== "created" ||
          order.paymentStatus !== "unpaid" ||
          order.orderStatus !== "pending" ||
          order.reservationStatus !== "reserved"
        ) {
          currentPayment.status = "review";
          currentPayment.providerPaymentId = data.razorpay_payment_id;
          await currentPayment.save({ session });
          reconciliationRequired = true;
          return;
        }
        if (
          Math.round(currentPayment.amount * 100) !==
          Math.round(order.totalAmount * 100)
        )
          throw Object.assign(
            new Error("Payment amount does not match the order"),
            { status: 409 },
          );
        currentPayment.status = "paid";
        currentPayment.providerPaymentId = data.razorpay_payment_id;
        await currentPayment.save({ session });
        order.paymentStatus = "paid";
        order.paidAt = new Date();
        order.orderStatus = "paid";
        order.reservationStatus = "fulfilled";
        order.reservationExpiresAt = undefined;
        order.statusHistory.push({
          status: "paid",
          note: "Payment verified by Razorpay Checkout signature",
        });
        await order.save({ session });
      });
    } finally {
      await session.endSession();
    }
    if (reconciliationRequired)
      return fail(
        res,
        409,
        "Payment was received after this order reservation ended. Please contact support for reconciliation.",
      );
    res.json({ verified: true });
  }),
);
app.post(
  "/api/orders",
  auth,
  roles("customer"),
  wrap(async (req, res) => {
    const data = z
      .object({
        items: z
          .array(
            z
              .object({
                productId: z.string().regex(/^[a-f\d]{24}$/i),
                quantity: z.number().int().min(1).max(1000),
              })
              .strict(),
          )
          .min(1)
          .max(30),
        paymentMethod: z.enum(["cod", "razorpay"]),
        deliveryAddress: z
          .object({
            name: z.string().trim().min(2).max(100),
            phone: z.string().regex(/^\+?[\d\s()-]{7,20}$/),
            address: z.string().trim().min(5).max(300),
            city: z.string().trim().min(2).max(80),
            state: z.string().trim().min(2).max(80),
            postalCode: z.string().regex(/^[a-z\d -]{4,12}$/i),
          })
          .strict(),
      })
      .strict()
      .parse(req.body);
    if (data.paymentMethod === "razorpay" && !hasRazorpayTestKeys())
      return fail(
        res,
        503,
        "Razorpay test credentials are not configured; choose cash on delivery or configure test keys",
      );
    const session = await mongoose.startSession();
    try {
      let created;
      await session.withTransaction(async () => {
        const snapshots = [];
        for (const item of data.items) {
          const product = await Product.findOneAndUpdate(
            {
              _id: item.productId,
              isActive: true,
              stock: { $gte: item.quantity },
            },
            { $inc: { stock: -item.quantity } },
            { new: true, session },
          );
          if (!product)
            throw Object.assign(
              new Error(
                "One or more products are unavailable in the requested quantity",
              ),
              { status: 409 },
            );
          snapshots.push({
            product: product._id,
            name: product.name,
            image: imageForProduct(product),
            price: product.price,
            quantity: item.quantity,
          });
        }
        const total = snapshots.reduce(
          (sum, item) => sum + item.price * item.quantity,
          0,
        );
        [created] = await Order.create(
          [
            {
              orderNumber: `VO-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
              customer: req.user._id,
              items: snapshots,
              deliveryAddress: data.deliveryAddress,
              subtotal: total,
              totalAmount: total,
              paymentMethod: data.paymentMethod,
              paymentStatus: "unpaid",
              orderStatus: "pending",
              reservationStatus: "reserved",
              reservationExpiresAt:
                data.paymentMethod === "razorpay"
                  ? new Date(Date.now() + 15 * 60 * 1000)
                  : undefined,
              statusHistory: [
                {
                  status: "pending",
                  note: "Order placed and inventory reserved",
                },
              ],
            },
          ],
          { session },
        );
      });
      if (data.paymentMethod === "razorpay") {
        const gateway = new Razorpay({
          key_id: process.env.RAZORPAY_KEY_ID,
          key_secret: process.env.RAZORPAY_KEY_SECRET,
        });
        let rpOrder;
        try {
          rpOrder = await gateway.orders.create({
            amount: Math.round(created.totalAmount * 100),
            currency: "INR",
            receipt: created.orderNumber,
          });
        } catch (error) {
          const rollback = await mongoose.startSession();
          try {
            await rollback.withTransaction(async () => {
              const order = await Order.findById(created._id).session(rollback);
              if (order && !order.stockRestored) {
                for (const item of order.items)
                  await Product.updateOne(
                    { _id: item.product },
                    { $inc: { stock: item.quantity } },
                    { session: rollback },
                  );
                order.stockRestored = true;
                order.reservationStatus = "released";
                order.orderStatus = "cancelled";
                await order.save({ session: rollback });
              }
            });
          } finally {
            await rollback.endSession();
          }
          throw Object.assign(
            new Error(
              "Could not start online payment; reserved stock was released",
            ),
            { status: 502 },
          );
        }
        await Payment.create({
          order: created._id,
          providerOrderId: rpOrder.id,
          amount: created.totalAmount,
        });
        return res
          .status(201)
          .json({
            order: created,
            razorpayOrder: {
              id: rpOrder.id,
              amount: rpOrder.amount,
              currency: rpOrder.currency,
              keyId: process.env.RAZORPAY_KEY_ID,
            },
          });
      }
      res.status(201).json({ order: created });
    } catch (error) {
      if (error.status) return fail(res, error.status, error.message);
      throw error;
    } finally {
      await session.endSession();
    }
  }),
);
app.get(
  "/api/orders",
  auth,
  roles("admin"),
  wrap(async (req, res) => {
    const query = z
      .object({
        status: z
          .enum(["pending", "paid", "shipped", "delivered", "cancelled"])
          .optional(),
        search: z.string().max(100).optional(),
      })
      .parse(req.query);
    const filter = {};
    if (query.status) filter.orderStatus = query.status;
    if (query.search) {
      const safeSearch = query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const matchingCustomers = await User.find({
        $or: ["name", "email", "phone"].map((field) => ({
          [field]: { $regex: safeSearch, $options: "i" },
        })),
      }).distinct("_id");
      filter.$or = [
        { orderNumber: { $regex: safeSearch, $options: "i" } },
        { customer: { $in: matchingCustomers } },
      ];
    }
    res.json(
      await Order.find(filter)
        .populate("customer", "name email phone")
        .sort({ createdAt: -1 })
        .limit(250),
    );
  }),
);
app.get(
  "/api/orders/:id",
  auth,
  roles("admin"),
  wrap(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id))
      return fail(res, 400, "Order ID is invalid");
    const order = await Order.findById(req.params.id)
      .populate("customer", "name email phone")
      .populate("statusHistory.changedBy", "name email");
    order ? res.json(order) : fail(res, 404, "Order not found");
  }),
);
app.patch(
  "/api/orders/:id/status",
  auth,
  roles("admin"),
  wrap(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id))
      return fail(res, 400, "Order ID is invalid");
    const { status } = z
      .object({ status: z.enum(["paid", "shipped", "delivered", "cancelled"]) })
      .parse(req.body);
    const session = await mongoose.startSession();
    let updated;
    try {
      await session.withTransaction(async () => {
        const order = await Order.findById(req.params.id).session(session);
        if (!order)
          throw Object.assign(new Error("Order not found"), { status: 404 });
        const allowed = {
          pending: ["paid", "cancelled"],
          paid: ["shipped"],
          shipped: ["delivered"],
          delivered: [],
          cancelled: [],
        };
        if (!allowed[order.orderStatus].includes(status))
          throw Object.assign(new Error("Invalid order status transition"), {
            status: 409,
          });
        if (status === "paid" && order.paymentMethod !== "cod")
          throw Object.assign(
            new Error(
              "Online payments are marked paid only after verified payment confirmation",
            ),
            { status: 409 },
          );
        if (status === "cancelled") {
          if (order.paymentStatus !== "unpaid")
            throw Object.assign(
              new Error(
                "Paid orders must be refunded and reconciled before cancellation",
              ),
              { status: 409 },
            );
          await releaseOrderReservation(
            order,
            session,
            "Cancelled by administrator",
            req.user._id,
          );
          if (order.paymentMethod === "razorpay")
            await Payment.updateMany(
              { order: order._id, status: "created" },
              { $set: { status: "failed" } },
              { session },
            );
        } else {
          order.orderStatus = status;
          if (status === "paid") {
            order.paymentStatus = "paid";
            order.paidAt = new Date();
            order.reservationStatus = "fulfilled";
          }
          order.statusHistory.push({
            status,
            changedBy: req.user._id,
            note: `Status changed by ${req.user.name}`,
          });
          updated = await order.save({ session });
        }
        if (status === "cancelled") updated = order;
      });
    } finally {
      await session.endSession();
    }
    res.json(updated);
  }),
);

app.get(
  "/api/admin/dashboard",
  auth,
  roles("admin"),
  wrap(async (_req, res) => {
    const now = new Date();
    const today = businessDayStart(now);
    const tomorrow = businessDayEnd(now);
    const month = businessMonthStart(now);
    const [
      ordersToday,
      revenue,
      leads,
      products,
      lowStock,
      recentOrders,
      followUps,
    ] = await Promise.all([
      Order.countDocuments({ createdAt: { $gte: today, $lt: tomorrow } }),
      Order.aggregate([
        {
          $match: {
            paidAt: { $gte: month },
            paymentStatus: "paid",
            orderStatus: { $ne: "cancelled" },
          },
        },
        { $group: { _id: null, total: { $sum: "$totalAmount" } } },
      ]),
      Lead.countDocuments({ status: "new" }),
      Product.countDocuments({ isActive: true }),
      Product.countDocuments({ isActive: true, stock: { $lte: 5 } }),
      Order.find()
        .populate("customer", "name")
        .sort({ createdAt: -1 })
        .limit(6),
      Lead.find({
        status: { $in: ["new", "contacted"] },
        followUpDate: { $gte: today, $lt: tomorrow },
      }).limit(8),
    ]);
    res.json({
      ordersToday,
      monthlyRevenue: revenue[0]?.total || 0,
      newLeads: leads,
      totalProducts: products,
      lowStock,
      recentOrders,
      followUps,
    });
  }),
);

app.use((error, _req, res, _next) => {
  if (error instanceof z.ZodError)
    return res
      .status(400)
      .json({
        message: "Please check the information you entered and try again.",
        issues: error.issues.map((issue) => ({
          path: issue.path,
          message: issue.message,
        })),
      });
  if (error.code === 11000)
    return res
      .status(409)
      .json({ message: "A record with that value already exists" });
  if (
    error instanceof mongoose.Error.CastError ||
    error instanceof mongoose.Error.ValidationError ||
    (error instanceof SyntaxError && error.status === 400)
  )
    return res
      .status(400)
      .json({ message: "The request contains invalid data" });
  res
    .status(error.status || 500)
    .json({ message: error.status ? error.message : "Internal server error" });
});

export default app;
