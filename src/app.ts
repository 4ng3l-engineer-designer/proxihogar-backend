// src/app.ts
import express, { Application } from "express";
import cors from "cors";
import helmet from "helmet";
import authRoutes from "./routes/auth.routes";
import technicianRoutes from "./routes/technician.routes";
import nivelRoutes from "./routes/nivel.routes";
import paymentMethodRoutes from "./routes/paymentMethod.routes";
import districtRoutes from "./routes/district.routes";
import requestRoutes from "./routes/request.routes";
import paymentRoutes from "./routes/payment.routes";
import requestStatusRoutes from "./routes/requestStatus.routes";
import geocodeRoutes from "./routes/geocode.routes";
import nivelesRoutes from "./routes/niveles.routes";

const app: Application = express();

app.set("trust proxy", 1);

app.use(helmet());
app.use(cors());
app.use(express.json());

// Rutas
app.use("/api/auth", authRoutes);
app.use("/api/technicians/me/metodos-cobro", paymentMethodRoutes);
app.use("/api/technicians", nivelRoutes);
app.use("/api/technicians", technicianRoutes);
app.use("/api/districts", districtRoutes);
app.use("/api/requests", paymentRoutes);
app.use("/api/requests", requestRoutes);
app.use("/api/request-statuses", requestStatusRoutes);
app.use("/api/geocode", geocodeRoutes);
app.use("/api/niveles", nivelesRoutes);

export default app;
