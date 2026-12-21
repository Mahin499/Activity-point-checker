import { useState, useEffect, useRef } from "react";
import { FileText, Download, Maximize2, X } from "lucide-react";
import { fileUrl, fileBlob, download } from "@/lib/files";
import type { Attachment } from "@/lib/model";
import { Modal } from "./UI";
export function Document({
  file,
  uid,
  remove,requestId,
  thumb = false,
}: {
  file: Attachment;
  uid: string;requestId?:string;
  remove?: () => void;
  thumb?: boolean;
}) {
  const [url, U] = useState(""),
    [full, F] = useState(false),
    [error, E] = useState("");
  const [zoom,Z]=useState(1);
  const pdf = file.type === "application/pdf";
  const [page, P] = useState(1),
    [pages, N] = useState(1);
  const pdfFile = useRef<Blob | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, V] = useState(!thumb);
  useEffect(() => {
    if (!thumb || !ref.current) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((x) => x.isIntersecting)) {
          V(true);
          obs.disconnect();
        }
      },
      { rootMargin: "150px" },
    );
    obs.observe(ref.current);
    return () => obs.disconnect();
  }, [thumb]);
  useEffect(() => {
    if (!visible) return;
    let active = true,
      src = "";
    async function load() {
      if (pdf) {
        const { pdfPages } = await import("@/lib/ocr");
        const blob = pdfFile.current ?? (await evidence(uid,file.id,requestId));
        if (!thumb) pdfFile.current = blob;
        const count = await pdfPages(
          blob,
          async (_, c) => {
            src = c!.toDataURL("image/jpeg");
          },
          !full,
          full ? page : 0,
        );
        if (active) N(count);
      } else src = requestId?URL.createObjectURL(await evidence(uid,file.id,requestId)):await fileUrl(uid, file.id);
      if (active) U(src);else if(src.startsWith("blob:"))URL.revokeObjectURL(src);
    }
    load().catch(() => E("Preview unavailable. Try downloading the original."));
    return () => {
      active = false;
      if (src.startsWith("blob:")) URL.revokeObjectURL(src);
    };
  }, [uid, file.id, requestId,pdf, full, page, visible, thumb]);
  if (thumb)
    return url ? (
      <img className="thumbnail" src={url} alt="" loading="lazy" />
    ) : (
      <span ref={ref}>
        <FileText />
      </span>
    );
  const save = async () => {
    try {
      download(await evidence(uid, file.id,requestId), file.name);
    } catch {
      E("Download failed. Try again.");
    }
  };
  return (
    <div className="document">
      <button
        className="file-name"
        onClick={() => {
          U("");
          F(true);
        }}
      >
        {url && !full ? (
          <img className="thumbnail" src={url} alt="" />
        ) : (
          <FileText />
        )}
        <span>{file.name}</span>
        <Maximize2 size={16} />
      </button>
      <button aria-label="Download document" onClick={save}>
        <Download />
      </button>
      {remove && (
        <button aria-label="Remove document" onClick={remove}>
          <X />
        </button>
      )}
      {error && <small>{error}</small>}
      {full && (
        <Modal title="Document preview" close={() => F(false)}>
          <div className="between">
            <button className="secondary" disabled={zoom<=1} onClick={()=>Z(zoom-.5)}>Zoom out</button>
            {zoom*100}%
            <button className="secondary" disabled={zoom>=4} onClick={()=>Z(zoom+.5)}>Zoom in</button>
          </div>
          <div className="preview" style={{overflow:"auto",display:"block"}}>
            {url ? <img src={url} alt={file.name} style={{width:zoom*100+"%",maxWidth:"none",height:zoom*100+"%",maxHeight:"none"}} /> : error || "Loading…"}
          </div>
          {pdf && pages > 1 && (
            <div className="between">
              <button
                className="secondary"
                disabled={page <= 1}
                onClick={() => {
                  U("");
                  P(page - 1);
                }}
              >
                Previous
              </button>
              <span>
                {page} / {pages}
              </span>
              <button
                className="secondary"
                disabled={page >= pages}
                onClick={() => {
                  U("");
                  P(page + 1);
                }}
              >
                Next
              </button>
            </div>
          )}
          <button className="primary" onClick={save}>
            Download original
          </button>
        </Modal>
      )}
    </div>
  );
}

async function evidence(uid:string,fileId:string,requestId?:string){
 if(!requestId)return fileBlob(uid,fileId);
 const query=new URLSearchParams({studentId:uid,fileId,requestId});
 const res=await fetch("/api/faculty/document?"+query,{cache:"no-store"});
 if(!res.ok)throw Error("Unable to open file.");
 return res.blob();
}