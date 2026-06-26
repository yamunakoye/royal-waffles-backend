const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json());

// ── CONNECT TO MONGODB ──
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log("✅ MongoDB connected"))
  .catch(err => console.error("❌ MongoDB error:", err));

// ══════════════════════════════
//  SCHEMAS & MODELS
// ══════════════════════════════

// Menu Item
const menuSchema = new mongoose.Schema({
  category:    { type: String, enum: ["waffles", "juices", "combos"], required: true },
  emoji:       String,
  name:        { type: String, required: true },
  description: String,
  price:       { type: Number, required: true },
  badge:       String,
  available:   { type: Boolean, default: true },
}, { timestamps: true });

// Order
const orderSchema = new mongoose.Schema({
  customerName:  { type: String, required: true },
  customerPhone: { type: String, required: true },
  items: [{
    menuItemId: { type: mongoose.Schema.Types.ObjectId, ref: "MenuItem" },
    name:       String,
    price:      Number,
    quantity:   { type: Number, default: 1 },
  }],
  totalAmount: Number,
  status: {
    type: String,
    enum: ["placed", "preparing", "ready", "delivered"],
    default: "placed",
  },
  note: String,
}, { timestamps: true });

// Review
const reviewSchema = new mongoose.Schema({
  customerName: { type: String, required: true },
  rating:       { type: Number, min: 1, max: 5, required: true },
  comment:      { type: String, required: true },
  approved:     { type: Boolean, default: false },
}, { timestamps: true });

const MenuItem = mongoose.model("MenuItem", menuSchema);
const Order    = mongoose.model("Order",    orderSchema);
const Review   = mongoose.model("Review",   reviewSchema);

// ══════════════════════════════
//  MENU ROUTES
// ══════════════════════════════

// GET all menu items (optionally filter by category)
app.get("/api/menu", async (req, res) => {
  try {
    const filter = { available: true };
    if (req.query.category) filter.category = req.query.category;
    const items = await MenuItem.find(filter).sort({ createdAt: 1 });
    res.json({ success: true, data: items });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST add a new menu item (admin)
app.post("/api/menu", async (req, res) => {
  try {
    const item = await MenuItem.create(req.body);
    res.status(201).json({ success: true, data: item });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// PATCH update availability (admin)
app.patch("/api/menu/:id", async (req, res) => {
  try {
    const item = await MenuItem.findByIdAndUpdate(req.params.id, req.body, { new: true });
    res.json({ success: true, data: item });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// DELETE menu item (admin)
app.delete("/api/menu/:id", async (req, res) => {
  try {
    await MenuItem.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: "Item deleted" });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// ══════════════════════════════
//  ORDER ROUTES
// ══════════════════════════════

// POST place a new order
app.post("/api/orders", async (req, res) => {
  try {
    const { customerName, customerPhone, items, note } = req.body;
    const totalAmount = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
    const order = await Order.create({ customerName, customerPhone, items, totalAmount, note });
    res.status(201).json({ success: true, data: order });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// GET all orders (admin)
app.get("/api/orders", async (req, res) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    const orders = await Order.find(filter).sort({ createdAt: -1 });
    res.json({ success: true, data: orders });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET single order by ID
app.get("/api/orders/:id", async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: "Order not found" });
    res.json({ success: true, data: order });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// PATCH update order status (admin)
app.patch("/api/orders/:id/status", async (req, res) => {
  try {
    const { status } = req.body;
    const order = await Order.findByIdAndUpdate(
      req.params.id, { status }, { new: true }
    );
    res.json({ success: true, data: order });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// ══════════════════════════════
//  REVIEW ROUTES
// ══════════════════════════════

// POST submit a review
app.post("/api/reviews", async (req, res) => {
  try {
    const review = await Review.create(req.body);
    res.status(201).json({ success: true, data: review, message: "Review submitted! It will appear after approval." });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// GET all approved reviews (public)
app.get("/api/reviews", async (req, res) => {
  try {
    const reviews = await Review.find({ approved: true }).sort({ createdAt: -1 });
    res.json({ success: true, data: reviews });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PATCH approve a review (admin)
app.patch("/api/reviews/:id/approve", async (req, res) => {
  try {
    const review = await Review.findByIdAndUpdate(req.params.id, { approved: true }, { new: true });
    res.json({ success: true, data: review });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// ══════════════════════════════
//  STATS ROUTE (admin dashboard)
// ══════════════════════════════
app.get("/api/stats", async (req, res) => {
  try {
    const [totalOrders, totalReviews, orders] = await Promise.all([
      Order.countDocuments(),
      Review.countDocuments({ approved: true }),
      Order.find(),
    ]);
    const totalRevenue = orders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const statusCounts = orders.reduce((acc, o) => {
      acc[o.status] = (acc[o.status] || 0) + 1;
      return acc;
    }, {});
    res.json({ success: true, data: { totalOrders, totalRevenue, totalReviews, statusCounts } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Health check
app.get("/", (req, res) => res.json({ message: "👑 Royal Waffles API is running!" }));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));