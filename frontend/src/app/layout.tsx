import type { Metadata } from "next";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { AuthProvider } from "@/lib/authContext";

export const metadata: Metadata = {
  title: "CivicPulse AI | Civic Issue Reporting & Management System",
  description:
    "AI-powered municipal civic issue reporting, triage, tracking, and resolution platform.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">
        <AuthProvider>
          <div className="flex min-h-screen flex-col bg-slate-50">
            <Navbar />
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
              {children}
            </main>
            <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">
              CivicPulse AI &mdash; Transparent AI-Assisted Municipal Grievance Redressal
            </footer>
          </div>
        </AuthProvider>
      </body>
    </html>
  );
}
