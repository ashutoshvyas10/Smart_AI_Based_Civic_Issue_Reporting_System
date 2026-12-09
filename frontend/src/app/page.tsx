"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Cpu, MapPin, ShieldCheck } from "lucide-react";
import { getDashboardPathForRole, useAuth } from "@/lib/authContext";

const CATEGORIES = [
  { name: "Pothole", dept: "Roads & Public Works Dept." },
  { name: "Garbage", dept: "Sanitation & Solid Waste Dept." },
  { name: "Water Leakage", dept: "Water Supply Dept." },
  { name: "Streetlight Damage", dept: "Electrical & Street Lighting Dept." },
];

export default function HomePage() {
  const { user } = useAuth();

  return (
    <div className="space-y-10 py-4">
      <section className="rounded-2xl border border-slate-200 bg-gradient-to-br from-civic-900 via-civic-700 to-civic-600 p-8 text-white shadow-lg sm:p-12">
        <div className="max-w-3xl space-y-5">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-blue-100">
            <Cpu className="h-3.5 w-3.5" /> Multimodal AI Civic Triage
          </span>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Report Local Civic Issues with Verified AI Classification & Real-Time Tracking
          </h1>
          <p className="text-base text-blue-100 sm:text-lg">
            Upload a photo, describe the issue in English, Hindi, or Hinglish, and pin the exact
            OpenStreetMap coordinates. Our dual-model AI routes verified complaints to the right
            municipal department and tracks mandatory photographic resolution proof.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            {user ? (
              <Link
                href={getDashboardPathForRole(user.role)}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-civic-900 shadow hover:bg-blue-50"
              >
                Open My Dashboard <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-civic-900 shadow hover:bg-blue-50"
                >
                  Register as Citizen <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 py-3 text-sm font-semibold text-white hover:bg-white/20"
                >
                  Sign In (Citizen / Officer / Admin)
                </Link>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="grid gap-5 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <Cpu className="h-7 w-7 text-civic-600" />
          <h2 className="mt-3 text-base font-bold text-slate-900">Dual-Model AI Triage</h2>
          <p className="mt-1.5 text-sm text-slate-600">
            MobileNetV2 vision and TF-IDF Logistic Regression text models cross-check each
            complaint. Conflicting or low-confidence cases are flagged for human review.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <MapPin className="h-7 w-7 text-civic-600" />
          <h2 className="mt-3 text-base font-bold text-slate-900">Geospatial Duplicate Guard</h2>
          <p className="mt-1.5 text-sm text-slate-600">
            OpenStreetMap pinpointing combines with text, time, and perceptual image hashing to
            link related reports without discarding citizen submissions.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <ShieldCheck className="h-7 w-7 text-civic-600" />
          <h2 className="mt-3 text-base font-bold text-slate-900">Mandatory Proof Verification</h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Departments must upload completion photos and remarks for review, and citizens can
            reopen resolved tickets if an issue remains unfixed.
          </p>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">Supported Civic Categories & Routing</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {CATEGORIES.map((cat) => (
            <div key={cat.name} className="rounded-lg border border-slate-100 bg-slate-50 p-4">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span className="text-sm font-bold text-slate-900">{cat.name}</span>
              </div>
              <p className="mt-1 text-xs text-slate-600">{cat.dept}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
