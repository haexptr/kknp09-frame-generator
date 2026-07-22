import { useState, useRef, useEffect, useCallback } from "react";

const FRAME_URL = "/Live_report_fix.png";

const OUTPUT_W = 1080;
const OUTPUT_H = 1920;

export default function App() {
    const [videoFile, setVideoFile] = useState(null);
    const [videoURL, setVideoURL] = useState(null);
    const [frameImg, setFrameImg] = useState(null);
    const [renderProgress, setRenderProgress] = useState(0);
    const [isRendering, setIsRendering] = useState(false);
    const [renderDone, setRenderDone] = useState(false);
    const [downloadURL, setDownloadURL] = useState(null);
    const [isDragging, setIsDragging] = useState(false);
    const [videoReady, setVideoReady] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [isPlaying, setIsPlaying] = useState(false);

    const videoRef = useRef(null);
    const previewCanvasRef = useRef(null);
    const fileInputRef = useRef(null);
    const animFrameRef = useRef(null);
    const mediaRecorderRef = useRef(null);
    const chunksRef = useRef([]);

    useEffect(() => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = FRAME_URL;
        img.onload = () => setFrameImg(img);
        img.onerror = () => {
            const fallback = new Image();
            fallback.src =
                "data:image/svg+xml;base64," +
                btoa(
                    `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
            <defs>
              <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#e8f4ff" stop-opacity="0.9"/>
                <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
              </linearGradient>
            </defs>
            <rect width="1080" height="400" fill="url(#bg)"/>
            <rect y="1520" width="1080" height="400" fill="#e8f4ff" opacity="0.9"/>
            <text x="540" y="200" font-family="Arial" font-size="60" fill="#1565C0" text-anchor="middle" font-weight="bold">KKNP-09</text>
            <text x="540" y="280" font-family="Arial" font-size="36" fill="#FF6B35" text-anchor="middle">Desa Tambak Sari</text>
            <text x="540" y="340" font-family="Arial" font-size="30" fill="#333" text-anchor="middle">- Live Report -</text>
          </svg>`
                );
            fallback.onload = () => setFrameImg(fallback);
        };
    }, []);

    const drawPreview = useCallback(() => {
        const canvas = previewCanvasRef.current;
        const video = videoRef.current;
        if (!canvas || !video || !frameImg) return;

        const ctx = canvas.getContext("2d");
        canvas.width = OUTPUT_W;
        canvas.height = OUTPUT_H;

        ctx.clearRect(0, 0, OUTPUT_W, OUTPUT_H);
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, OUTPUT_W, OUTPUT_H);

        const vW = video.videoWidth || OUTPUT_W;
        const vH = video.videoHeight || OUTPUT_H;
        const scale = Math.max(OUTPUT_W / vW, OUTPUT_H / vH);
        const drawW = vW * scale;
        const drawH = vH * scale;
        const ox = (OUTPUT_W - drawW) / 2;
        const oy = (OUTPUT_H - drawH) / 2;
        ctx.drawImage(video, ox, oy, drawW, drawH);

        ctx.drawImage(frameImg, 0, 0, OUTPUT_W, OUTPUT_H);
    }, [frameImg]);

    useEffect(() => {
        if (!videoReady || !frameImg) return;
        const loop = () => {
            drawPreview();
            animFrameRef.current = requestAnimationFrame(loop);
        };
        animFrameRef.current = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(animFrameRef.current);
    }, [videoReady, frameImg, drawPreview]);

    const handleFile = (file) => {
        if (!file || !file.type.startsWith("video/")) return;
        setRenderDone(false);
        setDownloadURL(null);
        setRenderProgress(0);
        setVideoReady(false);
        setIsPlaying(false);
        const url = URL.createObjectURL(file);
        setVideoFile(file);
        setVideoURL(url);
    };

    const handleDrop = (e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files[0];
        handleFile(file);
    };

    const handleVideoLoaded = () => {
        setVideoReady(true);
        setDuration(videoRef.current?.duration || 0);
        videoRef.current?.pause();
    };

    const togglePlay = () => {
        if (!videoRef.current) return;
        if (isPlaying) {
            videoRef.current.pause();
            setIsPlaying(false);
        } else {
            videoRef.current.play();
            setIsPlaying(true);
        }
    };

    const handleTimeUpdate = () => {
        if (videoRef.current) setCurrentTime(videoRef.current.currentTime);
    };

    const handleSeek = (e) => {
        const t = parseFloat(e.target.value);
        if (videoRef.current) {
            videoRef.current.currentTime = t;
            setCurrentTime(t);
        }
    };

    const renderAndDownload = async () => {
        if (!videoRef.current || !frameImg || !videoReady) return;
        setIsRendering(true);
        setRenderDone(false);
        setRenderProgress(0);
        setDownloadURL(null);

        const canvas = document.createElement("canvas");
        canvas.width = OUTPUT_W;
        canvas.height = OUTPUT_H;
        const ctx = canvas.getContext("2d");

        const stream = canvas.captureStream(30);

        // Ambil stream audio dari video asli
        const vid = videoRef.current;
        let videoStream;
        try {
            if (vid.captureStream) {
                videoStream = vid.captureStream();
            } else if (vid.mozCaptureStream) {
                videoStream = vid.mozCaptureStream();
            }
        } catch (err) {
            console.warn("Gagal mendapatkan stream video:", err);
        }

        if (videoStream) {
            videoStream.getAudioTracks().forEach(track => {
                stream.addTrack(track);
            });
        }

        let mimeType = "video/webm;codecs=vp9";
        if (!MediaRecorder.isTypeSupported(mimeType)) {
            mimeType = "video/webm;codecs=vp8";
        }
        if (!MediaRecorder.isTypeSupported(mimeType)) {
            mimeType = "video/webm";
        }

        const recorder = new MediaRecorder(stream, {
            mimeType,
            videoBitsPerSecond: 8000000,
            audioBitsPerSecond: 128000,
        });
        mediaRecorderRef.current = recorder;
        chunksRef.current = [];

        recorder.ondataavailable = (e) => {
            if (e.data.size > 0) chunksRef.current.push(e.data);
        };


        recorder.onstop = () => {
            const blob = new Blob(chunksRef.current, { type: "video/webm" });
            const url = URL.createObjectURL(blob);
            setDownloadURL(url);
            setIsRendering(false);
            setRenderDone(true);
            setRenderProgress(100);
            vid.pause();
        };

        // Tunggu video kembali ke detik 0
        await new Promise((resolve) => {
            const onSeeked = () => {
                vid.removeEventListener("seeked", onSeeked);
                resolve();
            };
            vid.addEventListener("seeked", onSeeked);
            vid.currentTime = 0;
        });

        const dur = vid.duration;
        const startTime = performance.now();

        recorder.start();
        vid.play(); // Jalankan video agar gambar bergerak

        const renderFrame = () => {
            // Karena MediaRecorder merekam secara real-time, kita stop berdasarkan waktu aktual
            const elapsed = (performance.now() - startTime) / 1000;
            if (elapsed >= dur) {
                recorder.stop();
                return;
            }

            ctx.clearRect(0, 0, OUTPUT_W, OUTPUT_H);
            ctx.fillStyle = "#000";
            ctx.fillRect(0, 0, OUTPUT_W, OUTPUT_H);

            const vW = vid.videoWidth || OUTPUT_W;
            const vH = vid.videoHeight || OUTPUT_H;
            const scale = Math.max(OUTPUT_W / vW, OUTPUT_H / vH);
            const drawW = vW * scale;
            const drawH = vH * scale;
            const ox = (OUTPUT_W - drawW) / 2;
            const oy = (OUTPUT_H - drawH) / 2;
            ctx.drawImage(vid, ox, oy, drawW, drawH);
            ctx.drawImage(frameImg, 0, 0, OUTPUT_W, OUTPUT_H);

            const pct = Math.round((elapsed / dur) * 100);
            setRenderProgress(pct);

            requestAnimationFrame(renderFrame);
        };

        requestAnimationFrame(renderFrame);
    };

    const formatTime = (s) => {
        const m = Math.floor(s / 60);
        const sec = Math.floor(s % 60);
        return `${m}:${sec.toString().padStart(2, "0")}`;
    };

    return (
        <div className="min-h-screen bg-[#060E1A] text-white font-sans">
            {/* Header */}
            <header className="flex items-center justify-between px-8 py-5 border-b border-white/10">
                <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center shadow-lg shadow-blue-900/40">
                        <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.069A1 1 0 0121 8.845v6.31a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                        </svg>
                    </div>
                    <div>
                        <p className="font-bold text-sm text-white tracking-wide">KKNP-09</p>
                        <p className="text-[10px] text-blue-400/80 tracking-widest uppercase">Frame Generator</p>
                    </div>
                </div>
                <div className="flex items-center gap-2 text-xs text-white/40">
                    <span className="w-2 h-2 rounded-full bg-orange-400 animate-pulse"></span>
                    Instagram Story · 1080×1920 · 9:16
                </div>
            </header>

            <main className="flex flex-col lg:flex-row gap-0 min-h-[calc(100vh-73px)]">
                {/* Left — Preview */}
                <div className="flex-1 flex items-center justify-center p-8 lg:p-12 bg-[#070F1C]">
                    <div className="flex flex-col items-center gap-5">
                        <p className="text-xs text-white/40 tracking-widest uppercase font-medium">Preview Real-time</p>

                        {/* Phone frame */}
                        <div className="relative" style={{ width: 260 }}>
                            {/* Phone shell */}
                            <div className="absolute inset-0 rounded-[2.5rem] bg-[#111827] border-2 border-white/10 shadow-2xl shadow-black/60 pointer-events-none z-10" />
                            {/* Notch */}
                            <div className="absolute top-3 left-1/2 -translate-x-1/2 w-20 h-5 bg-[#111827] rounded-full z-20" />
                            {/* Screen */}
                            <div
                                className="relative overflow-hidden rounded-[2.2rem] bg-black"
                                style={{ aspectRatio: "9/16", width: 260 }}
                            >
                                {videoURL ? (
                                    <>
                                        <video
                                            ref={videoRef}
                                            src={videoURL}
                                            className="absolute inset-0 w-full h-full object-cover"
                                            playsInline
                                            loop
                                            onLoadedData={handleVideoLoaded}
                                            onTimeUpdate={handleTimeUpdate}
                                        />
                                        <canvas
                                            ref={previewCanvasRef}
                                            className="absolute inset-0 w-full h-full object-cover z-10"
                                        />
                                    </>
                                ) : (
                                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                                        <div className="w-12 h-12 rounded-2xl bg-white/5 flex items-center justify-center">
                                            <svg className="w-6 h-6 text-white/30" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.069A1 1 0 0121 8.845v6.31a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                            </svg>
                                        </div>
                                        <p className="text-white/20 text-xs">Upload video dulu</p>
                                    </div>
                                )}

                                {/* Frame overlay shown on empty state for illustration */}
                                {!videoURL && frameImg && (
                                    <img
                                        src={FRAME_URL}
                                        alt="frame"
                                        className="absolute inset-0 w-full h-full object-cover z-20 pointer-events-none opacity-60"
                                    />
                                )}
                            </div>

                            {/* Bottom home bar indicator */}
                            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 w-20 h-1 bg-white/20 rounded-full z-20" />
                        </div>

                        {/* Video controls */}
                        {videoReady && (
                            <div className="w-full max-w-[260px] flex flex-col gap-2">
                                <div className="flex items-center gap-3">
                                    <button
                                        onClick={togglePlay}
                                        className="w-8 h-8 rounded-full bg-blue-600 hover:bg-blue-500 flex items-center justify-center transition-colors"
                                    >
                                        {isPlaying ? (
                                            <svg className="w-3.5 h-3.5 text-white" fill="currentColor" viewBox="0 0 24 24">
                                                <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
                                            </svg>
                                        ) : (
                                            <svg className="w-3.5 h-3.5 text-white ml-0.5" fill="currentColor" viewBox="0 0 24 24">
                                                <path d="M8 5v14l11-7z" />
                                            </svg>
                                        )}
                                    </button>
                                    <input
                                        type="range"
                                        min={0}
                                        max={duration}
                                        step={0.1}
                                        value={currentTime}
                                        onChange={handleSeek}
                                        className="flex-1 h-1 accent-blue-500"
                                    />
                                    <span className="text-[10px] text-white/40 tabular-nums">
                                        {formatTime(currentTime)}/{formatTime(duration)}
                                    </span>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* Right — Controls */}
                <div className="w-full lg:w-96 flex flex-col p-8 gap-6 border-l border-white/5">
                    <div>
                        <h2 className="text-lg font-semibold text-white mb-1">Upload & Render</h2>
                        <p className="text-xs text-white/40 leading-relaxed">
                            Upload video kamu, preview akan langsung tampil dengan frame KKNP-09. Klik Render untuk export.
                        </p>
                    </div>

                    {/* Upload Zone */}
                    <div
                        className={`relative border-2 border-dashed rounded-2xl p-8 flex flex-col items-center gap-4 cursor-pointer transition-all duration-200 ${isDragging
                                ? "border-blue-500 bg-blue-500/10"
                                : videoFile
                                    ? "border-green-500/40 bg-green-500/5"
                                    : "border-white/15 hover:border-white/30 bg-white/2"
                            }`}
                        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                        onDragLeave={() => setIsDragging(false)}
                        onDrop={handleDrop}
                        onClick={() => fileInputRef.current?.click()}
                    >
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="video/*"
                            className="hidden"
                            onChange={(e) => handleFile(e.target.files[0])}
                        />
                        {videoFile ? (
                            <>
                                <div className="w-12 h-12 rounded-2xl bg-green-500/15 flex items-center justify-center">
                                    <svg className="w-6 h-6 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                    </svg>
                                </div>
                                <div className="text-center">
                                    <p className="text-sm font-medium text-white">{videoFile.name}</p>
                                    <p className="text-xs text-white/40 mt-1">
                                        {(videoFile.size / 1024 / 1024).toFixed(1)} MB · {Math.round(duration)}s
                                    </p>
                                </div>
                                <p className="text-xs text-white/30">Klik untuk ganti video</p>
                            </>
                        ) : (
                            <>
                                <div className="w-12 h-12 rounded-2xl bg-blue-600/15 flex items-center justify-center">
                                    <svg className="w-6 h-6 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                                    </svg>
                                </div>
                                <div className="text-center">
                                    <p className="text-sm font-medium text-white/70">Drag & drop video di sini</p>
                                    <p className="text-xs text-white/30 mt-1">atau klik untuk browse</p>
                                </div>
                                <p className="text-xs text-white/20">MP4, MOV, AVI · Maks. 500MB</p>
                            </>
                        )}
                    </div>

                    {/* Spec Info */}
                    <div className="grid grid-cols-3 gap-3">
                        {[
                            { label: "Rasio", value: "9:16" },
                            { label: "Resolusi", value: "1080p" },
                            { label: "Format Out", value: "WebM" },
                        ].map((s) => (
                            <div key={s.label} className="bg-white/4 rounded-xl p-3 text-center">
                                <p className="text-xs font-semibold text-white/90">{s.value}</p>
                                <p className="text-[10px] text-white/35 mt-0.5">{s.label}</p>
                            </div>
                        ))}
                    </div>

                    {/* Frame info */}
                    <div className="flex items-center gap-3 bg-orange-500/8 border border-orange-500/20 rounded-xl px-4 py-3">
                        <div className="w-8 h-8 rounded-lg bg-orange-500/20 flex items-center justify-center flex-shrink-0">
                            <svg className="w-4 h-4 text-orange-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                            </svg>
                        </div>
                        <div>
                            <p className="text-xs font-medium text-orange-300">Frame KKNP-09 Aktif</p>
                            <p className="text-[10px] text-orange-400/60 mt-0.5">Live Report · Desa Tambak Sari</p>
                        </div>
                        <div className="ml-auto w-2 h-2 rounded-full bg-orange-400 animate-pulse" />
                    </div>

                    {/* Progress */}
                    {(isRendering || renderDone) && (
                        <div className="space-y-2">
                            <div className="flex justify-between items-center">
                                <span className="text-xs text-white/50">
                                    {isRendering ? "Rendering frame..." : "Selesai!"}
                                </span>
                                <span className="text-xs font-semibold text-blue-400">{renderProgress}%</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-white/8 overflow-hidden">
                                <div
                                    className="h-full rounded-full bg-gradient-to-r from-blue-600 to-blue-400 transition-all duration-150"
                                    style={{ width: `${renderProgress}%` }}
                                />
                            </div>
                            {renderDone && (
                                <p className="text-[11px] text-green-400/80">
                                    ✓ Video siap didownload
                                </p>
                            )}
                        </div>
                    )}

                    {/* Buttons */}
                    <div className="flex flex-col gap-3 mt-auto">
                        <button
                            disabled={!videoReady || isRendering}
                            onClick={renderAndDownload}
                            className={`w-full py-3.5 rounded-xl font-semibold text-sm transition-all duration-200 flex items-center justify-center gap-2 ${!videoReady || isRendering
                                    ? "bg-white/8 text-white/30 cursor-not-allowed"
                                    : "bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-900/40 active:scale-[0.98]"
                                }`}
                        >
                            {isRendering ? (
                                <>
                                    <svg className="w-4 h-4 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                    </svg>
                                    Rendering... {renderProgress}%
                                </>
                            ) : (
                                <>
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10" />
                                    </svg>
                                    Render & Download
                                </>
                            )}
                        </button>

                        {downloadURL && (
                            <a
                                href={downloadURL}
                                download="kknp09-live-report.webm"
                                className="w-full py-3.5 rounded-xl font-semibold text-sm bg-green-600 hover:bg-green-500 text-white text-center transition-all duration-200 flex items-center justify-center gap-2 shadow-lg shadow-green-900/30 active:scale-[0.98]"
                            >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                </svg>
                                Simpan Video (.webm)
                            </a>
                        )}
                    </div>

                    {/* Note */}
                    <p className="text-[10px] text-white/20 text-center leading-relaxed">
                        Proses rendering terjadi di browser kamu. Semakin panjang video, semakin lama prosesnya.
                        Output berformat WebM, bisa langsung diupload ke Instagram.
                    </p>
                </div>
            </main>
        </div>
    );
}