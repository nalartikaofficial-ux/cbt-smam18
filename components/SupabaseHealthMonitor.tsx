"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { createClient } from "@supabase/supabase-js";
import {
    Database,
    Activity,
    RefreshCw,
    ExternalLink,
    AlertTriangle,
    ShieldAlert,
    CheckCircle2,
    Server
} from "lucide-react";

interface DbHealthMetrics {
    db_size_bytes: number;
    max_size_bytes?: number;
    total_connections: number;
    active_connections: number;
}

const MAX_CONNECTIONS = 60;
const DEFAULT_MAX_STORAGE_BYTES = 500 * 1024 * 1024; // 500 MB
const REFRESH_INTERVAL_MS = 30_000;

function extractSupabaseProjectId(url?: string): string {
    if (!url) return "";
    try {
        const hostname = new URL(url).hostname;
        return hostname.split(".")[0] || "";
    } catch {
        return "";
    }
}

export default function SupabaseHealthMonitor() {
    const [metrics, setMetrics] = useState<DbHealthMetrics | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);
    const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const supabase = useMemo(() => {
        if (!supabaseUrl || !supabaseAnonKey) return null;
        return createClient(supabaseUrl, supabaseAnonKey);
    }, [supabaseUrl, supabaseAnonKey]);

    const projectId = useMemo(
        () => extractSupabaseProjectId(supabaseUrl),
        [supabaseUrl]
    );

    const supabaseReportsUrl = projectId
        ? `https://supabase.com/dashboard/project/${projectId}/reports/database`
        : "https://supabase.com/dashboard";

    const fetchHealthMetrics = useCallback(async () => {
        if (!supabase) {
            setError("Konfigurasi Supabase (URL / Anon Key) belum tersedia.");
            setIsLoading(false);
            return;
        }

        setIsLoading(true);
        setError(null);

        try {
            const { data, error: rpcError } = await supabase.rpc("get_db_health_metrics");
            if (rpcError) {
                throw rpcError;
            }

            const row = Array.isArray(data) ? data[0] : data;
            if (!row) {
                throw new Error("Data metrik kesehatan database kosong.");
            }

            setMetrics({
                db_size_bytes: Number(row.db_size_bytes ?? 0),
                max_size_bytes: row.max_size_bytes
                    ? Number(row.max_size_bytes)
                    : DEFAULT_MAX_STORAGE_BYTES,
                total_connections: Number(row.total_connections ?? 0),
                active_connections: Number(row.active_connections ?? 0)
            });
            setLastUpdated(new Date());
        } catch (err: unknown) {
            const message =
                err instanceof Error ? err.message : "Gagal memuat metrik kesehatan Supabase.";
            setError(message);
        } finally {
            setIsLoading(false);
        }
    }, [supabase]);

    useEffect(() => {
        fetchHealthMetrics();
        const intervalId = setInterval(fetchHealthMetrics, REFRESH_INTERVAL_MS);
        return () => clearInterval(intervalId);
    }, [fetchHealthMetrics]);

    const maxBytes = metrics?.max_size_bytes || DEFAULT_MAX_STORAGE_BYTES;
    const usedMb = metrics ? metrics.db_size_bytes / (1024 * 1024) : 0;
    const maxMb = maxBytes / (1024 * 1024);
    const storagePercent = metrics
        ? Math.min(100, Math.max(0, (metrics.db_size_bytes / maxBytes) * 100))
        : 0;

    const totalConnections = metrics?.total_connections ?? 0;
    const activeConnections = metrics?.active_connections ?? 0;
    const connectionPercent = Math.min(
        100,
        Math.max(0, (totalConnections / MAX_CONNECTIONS) * 100)
    );

    const statusLevel: "critical" | "warning" | "safe" = useMemo(() => {
        if (storagePercent >= 85 || totalConnections >= 50) {
            return "critical";
        }
        if (storagePercent >= 70 || totalConnections >= 35) {
            return "warning";
        }
        return "safe";
    }, [storagePercent, totalConnections]);

    const statusConfig = {
        safe: {
            bannerClass: "bg-emerald-50 border-emerald-200 text-emerald-900",
            badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
            icon: <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />,
            title: "Status Database Aman",
            message:
                "Kapasitas penyimpanan dan beban koneksi database berada dalam batas normal."
        },
        warning: {
            bannerClass: "bg-amber-50 border-amber-300 text-amber-900",
            badgeClass: "bg-amber-100 text-amber-800 border-amber-300",
            icon: <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />,
            title: "Peringatan: Beban / Kapasitas Mendekati Batas",
            message:
                "Segera bersihkan data lama yang tidak terpakai atau atur jeda gelombang login siswa agar tidak terjadi antrean."
        },
        critical: {
            bannerClass: "bg-rose-50 border-rose-300 text-rose-900",
            badgeClass: "bg-rose-100 text-rose-800 border-rose-300",
            icon: <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />,
            title: "KRITIS: Kapasitas / Koneksi Hampir Penuh!",
            message:
                "Segera bagi sesi ujian menjadi beberapa gelombang atau cek beban server di dashboard Supabase sekarang juga."
        }
    }[statusLevel];

    return (
        <section className="print-hidden space-y-3">
            {/* BANNER ALERT OTOMATIS */}
            {!error && metrics && (
                <div
                    className={`rounded-2xl border p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs ${statusConfig.bannerClass}`}
                >
                    <div className="flex items-start sm:items-center gap-3">
                        {statusConfig.icon}
                        <div>
                            <div className="text-xs sm:text-sm font-extrabold tracking-tight">
                                {statusConfig.title}
                            </div>
                            <p className="text-[11px] sm:text-xs opacity-90 mt-0.5">
                                {statusConfig.message}
                            </p>
                        </div>
                    </div>
                    <span
                        className={`self-start sm:self-center px-2.5 py-1 rounded-full border text-[10px] font-bold uppercase tracking-wider shrink-0 ${statusConfig.badgeClass}`}
                    >
                        {statusLevel === "safe"
                            ? "Aman"
                            : statusLevel === "warning"
                            ? "Waspada"
                            : "Kritis"}
                    </span>
                </div>
            )}

            {/* KARTU MONITORING */}
            <div className="bg-white p-4 sm:p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2.5">
                        <div className="p-2 rounded-xl bg-blue-50 text-blue-700 border border-blue-100 shrink-0">
                            <Server className="w-4 h-4" />
                        </div>
                        <div>
                            <h3 className="font-bold text-xs sm:text-sm text-slate-900">
                                Monitor Kesehatan & Kapasitas Supabase
                            </h3>
                            <p className="text-[10.5px] sm:text-[11px] text-slate-500">
                                Pembaruan otomatis setiap 30 detik
                                {lastUpdated
                                    ? ` • Terakhir diperbarui ${lastUpdated.toLocaleTimeString("id-ID")}`
                                    : ""}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                        <button
                            type="button"
                            onClick={fetchHealthMetrics}
                            disabled={isLoading}
                            className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-60"
                        >
                            <RefreshCw
                                className={`w-3.5 h-3.5 ${isLoading ? "animate-spin text-blue-600" : ""}`}
                            />
                            <span>Refresh</span>
                        </button>

                        <a
                            href={supabaseReportsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 transition-all"
                        >
                            <span>Buka Grafik CPU Supabase</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                    </div>
                </div>

                {error ? (
                    <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>Gagal memuat metrik: {error}</span>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* INDIKATOR 1: STORAGE DATABASE */}
                        <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                                    <Database className="w-4 h-4 text-blue-600" />
                                    <span>Storage Database</span>
                                </div>
                                <span className="text-xs font-extrabold text-slate-900">
                                    {usedMb.toFixed(2)} MB / {maxMb.toFixed(0)} MB (
                                    {storagePercent.toFixed(1)}%)
                                </span>
                            </div>

                            <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                    className={`h-full rounded-full transition-all duration-500 ${
                                        storagePercent >= 85
                                            ? "bg-rose-500"
                                            : storagePercent >= 70
                                            ? "bg-amber-500"
                                            : "bg-emerald-500"
                                    }`}
                                    style={{ width: `${storagePercent}%` }}
                                />
                            </div>

                            <p className="text-[11px] text-slate-500">
                                Batas paket gratis Supabase: 500 MB.
                            </p>
                        </div>

                        {/* INDIKATOR 2: BEBAN KONEKSI / AKTIVITAS */}
                        <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                                    <Activity className="w-4 h-4 text-indigo-600" />
                                    <span>Beban Koneksi / Aktivitas</span>
                                </div>
                                <span className="text-xs font-extrabold text-slate-900">
                                    {totalConnections} / {MAX_CONNECTIONS} koneksi
                                </span>
                            </div>

                            <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                    className={`h-full rounded-full transition-all duration-500 ${
                                        totalConnections >= 50
                                            ? "bg-rose-500"
                                            : totalConnections >= 35
                                            ? "bg-amber-500"
                                            : "bg-blue-600"
                                    }`}
                                    style={{ width: `${connectionPercent}%` }}
                                />
                            </div>

                            <p className="text-[11px] text-slate-500">
                                Koneksi aktif berjalan saat ini:{" "}
                                <span className="font-bold text-slate-700">
                                    {activeConnections}
                                </span>
                            </p>
                        </div>
                    </div>
                )}
            </div>
        </section>
    );
}
