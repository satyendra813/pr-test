const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const morgan = require("morgan");
require("dotenv").config();

const app = express();
const PORT = process.env.AUTH_PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(morgan("dev"));
app.use("/uploads", express.static("uploads"));
// MongoDB Connection
mongoose
	.connect(process.env.MONGODB_URI || "mongodb://localhost:27017/echoverse", {
		useNewUrlParser: true,
		useUnifiedTopology: true,
	})
	.then(() => console.log("Auth Service: Connected to MongoDB"))
	.catch((err) =>
		console.error("Auth Service: MongoDB connection error:", err)
	);

// Routes
app.use("/api/auth", require("./routes/auth"));

// Error handling middleware
app.use((err, req, res, next) => {
	console.error(err.stack);
	res.status(500).json({ error: "Something went wrong!" });
});

// Start server
app.listen(PORT, () => {
	console.log(`Auth Service is running on port ${PORT}`);
});

module.exports = app;
