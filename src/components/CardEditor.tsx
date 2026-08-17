import { useEffect, useRef, useState } from "react";

type Props = {
  html: string;
  onChange: (html: string) => void;
  onPaint: () => void;
};

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function CardEditor({ html, onChange, onPaint }: Props) {
  const editorRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [fontColor, setFontColor] = useState("#252933");
  const [highlight, setHighlight] = useState("#fff1a8");

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (el.innerHTML !== html) el.innerHTML = html;
  }, [html]);

  const command = (name: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(name, false, value);
    if (editorRef.current) onChange(editorRef.current.innerHTML);
  };

  const onInput = () => {
    if (editorRef.current) onChange(editorRef.current.innerHTML);
  };

  const onChooseImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !file.type.startsWith("image/")) return;
    const dataUrl = await fileToDataUrl(file);
    editorRef.current?.focus();
    document.execCommand("insertImage", false, dataUrl);
    if (editorRef.current) onChange(editorRef.current.innerHTML);
  };

  return (
    <div className="card-editor">
      <div className="editor-toolbar" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" title="太字" onClick={() => command("bold")}><b>B</b></button>
        <button type="button" title="斜体" onClick={() => command("italic")}><i>I</i></button>
        <button type="button" title="下線" onClick={() => command("underline")}><u>U</u></button>
        <span className="editor-divider" />
        <label className="mini-color" title="文字色">
          A
          <input value={fontColor} type="color" onChange={(e) => { setFontColor(e.target.value); command("foreColor", e.target.value); }} />
        </label>
        <label className="mini-color mini-color--highlight" title="ハイライト">
          ●
          <input value={highlight} type="color" onChange={(e) => { setHighlight(e.target.value); command("hiliteColor", e.target.value); }} />
        </label>
        <span className="editor-divider" />
        <button type="button" title="箇条書き" onClick={() => command("insertUnorderedList")}>•≡</button>
        <button type="button" title="番号付きリスト" onClick={() => command("insertOrderedList")}>1≡</button>
        <button type="button" title="左揃え" onClick={() => command("justifyLeft")}>≡</button>
        <button type="button" title="中央揃え" onClick={() => command("justifyCenter")}>≡</button>
        <span className="editor-divider" />
        <button type="button" title="画像を挿入" onClick={() => fileRef.current?.click()}>▧ 画像</button>
        <button type="button" title="ペイントを開く" onClick={onPaint}>✎ ペイント</button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={onChooseImage} />
      </div>

      <div
        ref={editorRef}
        className="rich-editor"
        contentEditable
        suppressContentEditableWarning
        data-placeholder="ここに詳しい説明を書いてください…"
        onInput={onInput}
        onPointerDown={(e) => e.stopPropagation()}
      />
    </div>
  );
}
