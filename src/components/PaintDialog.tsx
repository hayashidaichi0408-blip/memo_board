import { useEffect, useRef, useState } from "react";

type Props = { initial?: string; onClose: () => void; onSave: (dataUrl: string) => void };

export function PaintDialog({ initial, onClose, onSave }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef({ x: 0, y: 0 });
  const [size, setSize] = useState(4);
  const [color, setColor] = useState("#20242c");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = 900;
    canvas.height = 520;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (initial) {
      const image = new Image();
      image.onload = () => ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      image.src = initial;
    }
  }, [initial]);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    drawing.current = true;
    last.current = point(event);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const p = point(event);
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  };

  const clear = () => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  return (
    <div className="paint-backdrop" onPointerDown={(e) => e.stopPropagation()}>
      <div className="paint-dialog">
        <div className="paint-header">
          <strong>ペイント</strong>
          <div className="paint-tools">
            <label>色 <input type="color" value={color} onChange={(e) => setColor(e.target.value)} /></label>
            <label>太さ <input type="range" min="1" max="30" value={size} onChange={(e) => setSize(Number(e.target.value))} /></label>
            <button type="button" onClick={clear}>消す</button>
            <button type="button" onClick={onClose}>閉じる</button>
            <button type="button" className="paint-save" onClick={() => onSave(canvasRef.current!.toDataURL("image/png"))}>保存</button>
          </div>
        </div>
        <canvas ref={canvasRef} onPointerDown={start} onPointerMove={move} onPointerUp={() => { drawing.current = false; }} onPointerCancel={() => { drawing.current = false; }} />
      </div>
    </div>
  );
}
