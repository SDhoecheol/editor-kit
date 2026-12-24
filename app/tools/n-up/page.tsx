"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { PDFDocument, rgb, degrees, PDFPage } from "pdf-lib";

export default function NUpPage() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [filePages, setFilePages] = useState<number>(0);
  const [pdfW, setPdfW] = useState<number>(0);
  const [pdfH, setPdfH] = useState<number>(0);
  const [fileBuffer, setFileBuffer] = useState<ArrayBuffer | null>(null);

  const [paperW, setPaperW] = useState<number>(310);
  const [paperH, setPaperH] = useState<number>(225);
  const [spacingMode, setSpacingMode] = useState<"custom" | "equal">("custom");
  const [gapXInput, setGapXInput] = useState<string>("0");
  const [gapYInput, setGapYInput] = useState<string>("0");
  const [sides, setSides] = useState<1 | 2>(2);
  const [isHeadToHead, setIsHeadToHead] = useState<boolean>(true);
  const [cropMarks, setCropMarks] = useState<boolean>(true);

  const parseGap = (val: string) => {
    const n = parseFloat(val);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const customGapX = parseGap(gapXInput);
  const customGapY = parseGap(gapYInput);
  const calcGapX = spacingMode === "equal" ? 0 : customGapX;
  const calcGapY = spacingMode === "equal" ? 0 : customGapY;

  const [previewPageIndex, setPreviewPageIndex] = useState<number>(0);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // N-up calculation logic
  const { cols, rows, itemW, itemH, rotated90 } = useMemo(() => {
    if (!pdfW || !pdfH || !paperW || !paperH) return { cols: 0, rows: 0, itemW: 0, itemH: 0, rotated90: false };
    const calcCount = (paper: number, item: number, gap: number) => {
      if (item <= 0 || paper < item) return 0;
      return Math.floor((paper + gap) / (item + gap));
    };

    const opt1Cols = calcCount(paperW, pdfW, calcGapX);
    const opt1Rows = calcCount(paperH, pdfH, calcGapY);
    const opt1Total = opt1Cols * opt1Rows;

    const opt2Cols = calcCount(paperW, pdfH, calcGapX);
    const opt2Rows = calcCount(paperH, pdfW, calcGapY);
    const opt2Total = opt2Cols * opt2Rows;

    if (opt2Total > opt1Total) {
      return { cols: opt2Cols, rows: opt2Rows, itemW: pdfH, itemH: pdfW, rotated90: true };
    } else {
      return { cols: opt1Cols, rows: opt1Rows, itemW: pdfW, itemH: pdfH, rotated90: false };
    }
  }, [pdfW, pdfH, paperW, paperH, calcGapX, calcGapY]);

  const totalN = cols * rows;

  const cellW = cols > 0 ? paperW / cols : 0;
  const cellH = rows > 0 ? paperH / rows : 0;

  const appliedGapX =
    spacingMode === "equal"
      ? cols > 1
        ? Math.max(0, cellW - itemW)
        : 0
      : customGapX;

  const appliedGapY =
    spacingMode === "equal"
      ? rows > 1
        ? Math.max(0, cellH - itemH)
        : 0
      : customGapY;

  const outerMarginX =
    cols > 0
      ? Math.max(0, (paperW - (cols * itemW + Math.max(0, cols - 1) * appliedGapX)) / 2)
      : 0;
  const outerMarginY =
    rows > 0
      ? Math.max(0, (paperH - (rows * itemH + Math.max(0, rows - 1) * appliedGapY)) / 2)
      : 0;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf') return alert('PDF 파일만 가능합니다.');

    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const buffer = event.target?.result as ArrayBuffer;
        setFileBuffer(buffer);
        const pdfDoc = await PDFDocument.load(buffer);
        const pageCount = pdfDoc.getPageCount();
        const { width, height } = pdfDoc.getPages()[0].getSize();
        
        setPdfW(Math.round(width / 2.83465));
        setPdfH(Math.round(height / 2.83465));
        setFilePages(pageCount);
        setPreviewPageIndex(0);
      } catch (err) {
        alert("PDF 로드 오류가 발생했습니다.");
        removeFile();
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const removeFile = () => {
    setFileName(null); setFileBuffer(null); setFilePages(0); setPdfW(0); setPdfH(0);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    const fileInput = document.getElementById('file-upload') as HTMLInputElement;
    if (fileInput) fileInput.value = '';
  };

  const drawSheet = async (doc: PDFDocument, srcPage: PDFPage, sourceIndex: number) => {
    const MM_TO_PT = 2.83465;
    const markColor = rgb(0.1, 0.1, 0.1);
    const isBack = sides === 2 && (sourceIndex % 2 !== 0);

    const sheetW = paperW * MM_TO_PT; 
    const sheetH = paperH * MM_TO_PT;
    const slotW_pt = itemW * MM_TO_PT; 
    const slotH_pt = itemH * MM_TO_PT;
    const gapX_pt = appliedGapX * MM_TO_PT;
    const gapY_pt = appliedGapY * MM_TO_PT;

    const gridW_pt = cols * slotW_pt + Math.max(0, cols - 1) * gapX_pt;
    const gridH_pt = rows * slotH_pt + Math.max(0, rows - 1) * gapY_pt;
    
    const offsetX = (sheetW - gridW_pt) / 2; 
    const offsetY = (sheetH - gridH_pt) / 2;
    const page = doc.addPage([sheetW, sheetH]);

    const rawW_pt = pdfW * MM_TO_PT;
    const rawH_pt = pdfH * MM_TO_PT;
    const embeddedPage = await doc.embedPage(srcPage);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const mappedC = isBack ? cols - 1 - c : c;
        const isRotated180 = isHeadToHead ? ((mappedC + r) % 2 === 0) : false;
        
        const x = offsetX + c * (slotW_pt + gapX_pt); 
        const y = sheetH - offsetY - (r + 1) * slotH_pt - r * gapY_pt;
        
        let drawX = x;
        let drawY = y;
        let drawRot = 0;
        
        if (rotated90) {
          if (isRotated180) {
            drawX = x; drawY = y + slotH_pt; drawRot = -90;
          } else {
            drawX = x + slotW_pt; drawY = y; drawRot = 90;
          }
        } else {
          if (isRotated180) {
            drawX = x + slotW_pt; drawY = y + slotH_pt; drawRot = 180;
          } else {
            drawX = x; drawY = y; drawRot = 0;
          }
        }

        page.drawPage(embeddedPage, {
          x: drawX, y: drawY, width: rawW_pt, height: rawH_pt, rotate: degrees(drawRot)
        });
      }
    }

    if (cropMarks) {
      const l = 5 * MM_TO_PT; 
      const str = 0.5;
      const gridLeft = offsetX; const gridRight = offsetX + gridW_pt;
      const gridBottom = sheetH - offsetY - gridH_pt; const gridTop = sheetH - offsetY;

      const drawL = (sx: number, sy: number, ex: number, ey: number) => page.drawLine({ start: { x: sx, y: sy }, end: { x: ex, y: ey }, thickness: str, color: markColor });

      const addUnique = (arr: number[], val: number) => {
        if (!arr.some((v) => Math.abs(v - val) < 0.01)) arr.push(val);
      };

      const xMarks: number[] = [];
      for (let c = 0; c < cols; c++) {
        const slotLeft = offsetX + c * (slotW_pt + gapX_pt);
        addUnique(xMarks, slotLeft);
        addUnique(xMarks, slotLeft + slotW_pt);
      }

      const yMarks: number[] = [];
      for (let r = 0; r < rows; r++) {
        const slotBottom = sheetH - offsetY - (r + 1) * slotH_pt - r * gapY_pt;
        addUnique(yMarks, slotBottom);
        addUnique(yMarks, slotBottom + slotH_pt);
      }

      xMarks.forEach((cx) => {
        drawL(cx, gridTop, cx, gridTop + l);
        drawL(cx, gridBottom, cx, gridBottom - l);
      });
      yMarks.forEach((cy) => {
        drawL(gridLeft, cy, gridLeft - l, cy);
        drawL(gridRight, cy, gridRight + l, cy);
      });
    }
  };

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  
  useEffect(() => {
    if (!fileBuffer || filePages === 0 || totalN === 0) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      return;
    }
    
    if (timerRef.current) clearTimeout(timerRef.current);
    
    timerRef.current = setTimeout(async () => {
      try {
        const srcDoc = await PDFDocument.load(fileBuffer);
        const srcPages = srcDoc.getPages();
        const preDoc = await PDFDocument.create();
        
        await drawSheet(preDoc, srcPages[previewPageIndex], previewPageIndex);
        
        const pBytes = await preDoc.save();
        const newUrl = URL.createObjectURL(new Blob([pBytes as any], { type: 'application/pdf' }));
        setPreviewUrl(prev => {
          if (prev) URL.revokeObjectURL(prev);
          return newUrl;
        });
      } catch (e) {
        console.error(e);
      }
    }, 400); 
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileBuffer, paperW, paperH, spacingMode, appliedGapX, appliedGapY, sides, isHeadToHead, cropMarks, totalN, previewPageIndex]);

  const handleDownload = async () => {
    if (!fileBuffer || !fileName || totalN === 0) return;
    setIsGenerating(true);
    try {
      const srcDoc = await PDFDocument.load(fileBuffer);
      const srcPages = srcDoc.getPages();
      const fullDoc = await PDFDocument.create();
      
      for (let i = 0; i < srcPages.length; i++) {
        await drawSheet(fullDoc, srcPages[i], i);
      }
      
      const fullPdfBytes = await fullDoc.save();
      const blob = new Blob([fullPdfBytes as any], { type: 'application/pdf' });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      const gapSuffix =
        spacingMode === "equal"
          ? "_등분중앙"
          : customGapX > 0 || customGapY > 0
          ? `_간격${customGapX}x${customGapY}`
          : "";
      link.download = `${fileName.replace(/\.[^/.]+$/, "")}_두판걸이_${paperW}x${paperH}${gapSuffix}.pdf`;
      link.click();
    } catch (e) {
      alert("다운로드 중 오류가 발생했습니다.");
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-12 md:py-20 space-y-12">
      <header className="border-b-4 border-[#222222] dark:border-[#444444] pb-6 flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <span className="bg-[#222222] text-[#F5F4F0] dark:bg-[#333333] dark:text-[#EAEAEA] px-2 py-0.5 text-[10px] font-black tracking-widest">
              유틸리티 / 03
            </span>
            <span className="text-xs font-bold text-[#666666] dark:text-[#A0A0A0] tracking-widest">
              디지털 인쇄 터잡기
            </span>
          </div>
          <h1 className="text-4xl font-black text-[#222222] dark:text-[#EAEAEA] tracking-tight">
            두판걸이 조판 (N-up)
          </h1>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-4 xl:col-span-3 space-y-6">
          <div className="bg-white dark:bg-[#1E1E1E] border-2 border-dashed border-[#222222] dark:border-[#444444] p-6 relative hover:bg-[#F5F4F0] dark:hover:bg-[#2A2A2A] transition-colors">
            <input type="file" id="file-upload" accept=".pdf" onChange={handleFileUpload} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" />
            {!fileName ? (
              <div className="text-center pointer-events-none">
                <span className="material-symbols-outlined text-4xl mb-2 text-[#222222] dark:text-[#EAEAEA]">upload_file</span>
                <p className="text-sm font-black text-[#222222] dark:text-[#EAEAEA]">PDF 원고 업로드</p>
                <p className="text-xs font-bold text-[#A0A0A0] dark:text-[#666666] mt-1">예: A5 사이즈 등</p>
              </div>
            ) : (
              <div className="flex items-center gap-4 z-20 relative">
                <span className="material-symbols-outlined text-3xl text-red-600 dark:text-red-400">picture_as_pdf</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-[#222222] dark:text-[#EAEAEA] truncate">{fileName}</p>
                  <p className="text-xs font-mono text-[#666666] dark:text-[#A0A0A0] mt-0.5">{filePages}p | {pdfW}x{pdfH}mm</p>
                </div>
                <button onClick={removeFile} className="text-[#A0A0A0] hover:text-[#222222] dark:hover:text-[#EAEAEA] transition-colors flex items-center justify-center border border-[#E5E4E0] dark:border-[#444444] bg-white dark:bg-[#121212] w-8 h-8 rounded-none">
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-[#1E1E1E] border-2 border-[#222222] dark:border-[#444444] shadow-[4px_4px_0px_#222222] dark:shadow-[4px_4px_0px_#111111]">
            <div className="bg-[#F5F4F0] dark:bg-[#2A2A2A] px-5 py-3 border-b-2 border-[#222222] dark:border-[#444444] font-black text-[#222222] dark:text-[#EAEAEA] text-sm flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px]">tune</span> 조판 설정
            </div>
            <div className="p-5 space-y-5">
              
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#666666] dark:text-[#A0A0A0]">인쇄 용지 규격 (mm)</label>
                <div className="flex items-center gap-2">
                  <input type="number" value={paperW} onChange={e => setPaperW(Number(e.target.value))} className="w-full bg-[#F5F4F0] dark:bg-[#121212] border-2 border-[#E5E4E0] dark:border-[#333333] px-3 py-2 text-sm font-bold outline-none focus:border-[#222222] dark:focus:border-[#EAEAEA]" />
                  <span className="text-[#666666] font-bold">X</span>
                  <input type="number" value={paperH} onChange={e => setPaperH(Number(e.target.value))} className="w-full bg-[#F5F4F0] dark:bg-[#121212] border-2 border-[#E5E4E0] dark:border-[#333333] px-3 py-2 text-sm font-bold outline-none focus:border-[#222222] dark:focus:border-[#EAEAEA]" />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-[#666666] dark:text-[#A0A0A0]">배치 간격 방식</label>
                <div className="grid grid-cols-2 gap-0 border-2 border-[#222222] dark:border-[#444444]">
                  <button
                    type="button"
                    onClick={() => setSpacingMode("custom")}
                    className={`py-2.5 flex items-center justify-center transition-all border-r-2 border-[#222222] dark:border-[#444444] font-bold text-xs ${
                      spacingMode === "custom"
                        ? "bg-[#222222] text-[#F5F4F0] dark:bg-[#EAEAEA] dark:text-[#121212]"
                        : "bg-white dark:bg-[#1E1E1E] text-[#666666] dark:text-[#A0A0A0] hover:bg-[#F5F4F0] dark:hover:bg-[#2A2A2A]"
                    }`}
                  >
                    커스텀 간격
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpacingMode("equal")}
                    className={`py-2.5 flex items-center justify-center transition-all font-bold text-xs ${
                      spacingMode === "equal"
                        ? "bg-[#222222] text-[#F5F4F0] dark:bg-[#EAEAEA] dark:text-[#121212]"
                        : "bg-white dark:bg-[#1E1E1E] text-[#666666] dark:text-[#A0A0A0] hover:bg-[#F5F4F0] dark:hover:bg-[#2A2A2A]"
                    }`}
                  >
                    등분 중앙 배치
                  </button>
                </div>

                {spacingMode === "custom" ? (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-[#666666] dark:text-[#A0A0A0] shrink-0">가로</span>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        placeholder="0"
                        value={gapXInput}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === "" || Number(val) >= 0) setGapXInput(val);
                        }}
                        onBlur={() => {
                          if (gapXInput.trim() === "") setGapXInput("0");
                        }}
                        className="w-full bg-[#F5F4F0] dark:bg-[#121212] border-2 border-[#E5E4E0] dark:border-[#333333] px-2.5 py-2 text-sm font-bold outline-none focus:border-[#222222] dark:focus:border-[#EAEAEA]"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-[#666666] dark:text-[#A0A0A0] shrink-0">세로</span>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        placeholder="0"
                        value={gapYInput}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === "" || Number(val) >= 0) setGapYInput(val);
                        }}
                        onBlur={() => {
                          if (gapYInput.trim() === "") setGapYInput("0");
                        }}
                        className="w-full bg-[#F5F4F0] dark:bg-[#121212] border-2 border-[#E5E4E0] dark:border-[#333333] px-2.5 py-2 text-sm font-bold outline-none focus:border-[#222222] dark:focus:border-[#EAEAEA]"
                      />
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] font-bold text-[#666666] dark:text-[#A0A0A0] bg-[#F5F4F0] dark:bg-[#121212] border-2 border-[#E5E4E0] dark:border-[#333333] p-2.5 leading-snug">
                    용지를 안착 수만큼 균등 분할해 각 구역의 정중앙에 원고를 배치합니다.
                  </p>
                )}
              </div>

              {pdfW > 0 && (
                <div className="bg-blue-50 dark:bg-[#1A233A] border-2 border-blue-200 dark:border-blue-800 p-4">
                  <p className="text-xs font-bold text-blue-800 dark:text-blue-300">자동 계산 결과</p>
                  <p className="text-sm font-black text-blue-900 dark:text-blue-100 mt-1">
                    총 {totalN}개 안착 가능 ({cols} x {rows})
                  </p>
                  {totalN > 0 && spacingMode === "equal" && (
                    <div className="text-[11px] font-bold text-blue-700 dark:text-blue-300 mt-1.5 space-y-0.5">
                      <p>분할 구역: {Number(cellW.toFixed(1))} × {Number(cellH.toFixed(1))}mm</p>
                      <p>
                        자동 간격: 가로 {Number(appliedGapX.toFixed(1))}mm × 세로 {Number(appliedGapY.toFixed(1))}mm
                        {" "}(외곽 여백 {Number(outerMarginX.toFixed(1))} / {Number(outerMarginY.toFixed(1))}mm)
                      </p>
                    </div>
                  )}
                  {totalN > 0 && spacingMode === "custom" && (customGapX > 0 || customGapY > 0) && (
                    <p className="text-[11px] font-bold text-blue-700 dark:text-blue-300 mt-1">
                      커스텀 간격: 가로 {customGapX}mm × 세로 {customGapY}mm
                    </p>
                  )}
                  {totalN === 0 && <p className="text-xs text-red-600 mt-1">용지가 원고 및 간격보다 작습니다.</p>}
                </div>
              )}

              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-0 border-2 border-[#222222] dark:border-[#444444]">
                  <button onClick={() => setSides(1)} className={`py-3 flex flex-col items-center justify-center transition-all border-r-2 border-[#222222] dark:border-[#444444] ${sides === 1 ? 'bg-[#222222] text-[#F5F4F0] dark:bg-[#EAEAEA] dark:text-[#121212]' : 'bg-white dark:bg-[#1E1E1E] text-[#666666] dark:text-[#A0A0A0] hover:bg-[#F5F4F0] dark:hover:bg-[#2A2A2A]'}`}>
                    <span className="font-bold text-sm">단면</span>
                  </button>
                  <button onClick={() => setSides(2)} className={`py-3 flex flex-col items-center justify-center transition-all ${sides === 2 ? 'bg-[#222222] text-[#F5F4F0] dark:bg-[#EAEAEA] dark:text-[#121212]' : 'bg-white dark:bg-[#1E1E1E] text-[#666666] dark:text-[#A0A0A0] hover:bg-[#F5F4F0] dark:hover:bg-[#2A2A2A]'}`}>
                    <span className="font-bold text-sm">양면</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-0 border-2 border-[#222222] dark:border-[#444444]">
                  <button onClick={() => setIsHeadToHead(false)} className={`py-3 flex flex-col items-center justify-center transition-all border-r-2 border-[#222222] dark:border-[#444444] ${!isHeadToHead ? 'bg-[#222222] text-[#F5F4F0] dark:bg-[#EAEAEA] dark:text-[#121212]' : 'bg-white dark:bg-[#1E1E1E] text-[#666666] dark:text-[#A0A0A0] hover:bg-[#F5F4F0] dark:hover:bg-[#2A2A2A]'}`}>
                    <span className="font-bold text-sm">정방향 배치</span>
                  </button>
                  <button onClick={() => setIsHeadToHead(true)} className={`py-3 flex flex-col items-center justify-center transition-all ${isHeadToHead ? 'bg-[#222222] text-[#F5F4F0] dark:bg-[#EAEAEA] dark:text-[#121212]' : 'bg-white dark:bg-[#1E1E1E] text-[#666666] dark:text-[#A0A0A0] hover:bg-[#F5F4F0] dark:hover:bg-[#2A2A2A]'}`}>
                    <span className="font-bold text-sm">역방향 (머리맞대기)</span>
                  </button>
                </div>
              </div>
              
              <div className="flex items-center justify-between border-2 border-[#E5E4E0] dark:border-[#333333] p-4 bg-[#F5F4F0] dark:bg-[#121212]">
                <div>
                  <p className="font-bold text-sm text-[#222222] dark:text-[#EAEAEA] flex items-center gap-2">
                    <span className="material-symbols-outlined text-[16px]">crop_free</span> 재단선 표시
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" checked={cropMarks} onChange={(e) => setCropMarks(e.target.checked)} className="sr-only peer" />
                  <div className="w-11 h-6 bg-[#A0A0A0] dark:bg-[#666666] peer-focus:outline-none peer peer-checked:after:translate-x-full peer-checked:after:border-[#222222] after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-[#222222] after:border after:h-5 after:w-5 after:transition-all peer-checked:bg-[#222222] dark:peer-checked:bg-[#EAEAEA]"></div>
                </label>
              </div>
            </div>
          </div>

          <button 
            onClick={handleDownload} 
            disabled={!fileBuffer || isGenerating || totalN === 0} 
            className="w-full bg-[#222222] text-[#F5F4F0] dark:bg-[#EAEAEA] dark:text-[#121212] disabled:opacity-50 disabled:cursor-not-allowed border-2 border-[#222222] dark:border-[#EAEAEA] py-4 font-black shadow-[4px_4px_0px_#E5E4E0] dark:shadow-[4px_4px_0px_#111111] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0px_#E5E4E0] dark:hover:shadow-[2px_2px_0px_#111111] transition-all flex items-center justify-center gap-2 text-lg"
          >
            {isGenerating ? (
              <><span className="material-symbols-outlined text-[24px] animate-spin">refresh</span> 생성 중...</>
            ) : (
              <><span className="material-symbols-outlined text-[24px]">download</span> PDF 파일 저장</>
            )}
          </button>
        </div>

        <div className="lg:col-span-8 xl:col-span-9 bg-white dark:bg-[#1E1E1E] border-2 border-[#222222] dark:border-[#444444] flex flex-col h-[800px]">
          <div className="bg-[#222222] dark:bg-[#111111] px-6 py-4 flex items-center justify-between border-b-2 border-[#222222] dark:border-[#444444] shrink-0">
            <div className="flex items-center gap-4">
              <span className="text-[#F5F4F0] font-black tracking-widest text-xs">PREVIEW</span>
              {filePages > 0 && (
                <div className="flex items-center gap-3 text-[#F5F4F0] bg-[#333333] px-3 py-1 border border-[#444444]">
                  <button 
                    onClick={() => setPreviewPageIndex(p => Math.max(0, p - 1))} 
                    disabled={previewPageIndex === 0}
                    className="hover:text-white disabled:opacity-30 disabled:cursor-not-allowed text-xl font-bold leading-none"
                  >
                    &lt;
                  </button>
                  <span className="text-xs font-bold tracking-widest min-w-[60px] text-center">
                    {previewPageIndex + 1} / {filePages}
                  </span>
                  <button 
                    onClick={() => setPreviewPageIndex(p => Math.min(filePages - 1, p + 1))} 
                    disabled={previewPageIndex === filePages - 1}
                    className="hover:text-white disabled:opacity-30 disabled:cursor-not-allowed text-xl font-bold leading-none"
                  >
                    &gt;
                  </button>
                  {sides === 2 && (
                    <span className="ml-2 text-[10px] bg-[#555] px-2 py-0.5 rounded-sm">
                      {previewPageIndex % 2 !== 0 ? '뒷면(Back)' : '앞면(Front)'}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex-1 bg-[#2A2A2A] relative flex items-center justify-center overflow-hidden">
            {previewUrl ? (
              <div className="w-full h-full p-4 bg-[#121212]">
                <iframe src={`${previewUrl}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`} className="w-full h-full border-2 border-[#444444] bg-white" title="Imposed Preview" />
              </div>
            ) : (
              <div className="text-[#A0A0A0] dark:text-[#666666] text-center">
                <span className="material-symbols-outlined text-6xl mb-4 opacity-50">description</span>
                <p className="font-bold text-sm tracking-widest">PDF 원고를 업로드하면 조판 결과가 나타납니다.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
