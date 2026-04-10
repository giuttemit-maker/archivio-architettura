"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type ImageItem = {
  id: string;
  url: string;
  tags: string[];
  tagInput: string;
};

type DbImageRow = {
  id: string;
  image_url: string;
  tags: string | null;
  created_at: string;
};

function getStoragePathFromUrl(url: string) {
  const marker = "/storage/v1/object/public/References/";
  const index = url.indexOf(marker);

  if (index === -1) return null;

  return decodeURIComponent(url.slice(index + marker.length));
}

function parseTags(tags: string | null) {
  if (!tags) return [];
  return tags
    .split(",")
    .map((tag) => tag.trim().toLowerCase())
    .filter(Boolean);
}

function stringifyTags(tags: string[]) {
  return tags.join(",");
}

export default function Home() {
  const [images, setImages] = useState<ImageItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingImages, setLoadingImages] = useState(true);

  useEffect(() => {
    const loadImages = async () => {
      try {
        const { data, error } = await supabase
          .from("Images")
          .select("*")
          .order("created_at", { ascending: false });

        if (error) {
          console.error("LOAD ERROR:", error);
          alert(error.message);
          return;
        }

        const mapped = ((data as DbImageRow[]) || []).map((row) => ({
          id: row.id,
          url: row.image_url,
          tags: parseTags(row.tags),
          tagInput: "",
        }));

        setImages(mapped);
      } catch (error) {
        console.error("LOAD FLOW ERROR:", error);
      } finally {
        setLoadingImages(false);
      }
    };

    loadImages();
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);

    try {
      const fileExt = file.name.split(".").pop() || "jpg";
      const fileName = `${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from("References")
        .upload(fileName, file);

      if (uploadError) {
        console.error("UPLOAD ERROR:", uploadError);
        alert(uploadError.message);
        return;
      }

      const { data: publicUrlData } = supabase.storage
        .from("References")
        .getPublicUrl(fileName);

      const publicUrl = publicUrlData.publicUrl;

      const tagRes = await fetch("/api/tag", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          imageUrl: publicUrl,
        }),
      });

      const rawText = await tagRes.text();
      let tagData: any = {};

      try {
        tagData = JSON.parse(rawText);
      } catch {
        console.error("TAG RAW RESPONSE:", rawText);
        alert("La route /api/tag sta andando in errore. Guarda il terminale di VS Code.");
        return;
      }

      if (!tagRes.ok) {
        console.error("TAG ERROR:", tagData);
        alert(tagData.error || "Errore nel tagging automatico");
        return;
      }

      const aiTags = Array.isArray(tagData.tags) ? tagData.tags : [];

      const { data: insertedRow, error: insertError } = await supabase
        .from("Images")
        .insert([
          {
            image_url: publicUrl,
            tags: stringifyTags(aiTags),
          },
        ])
        .select()
        .single();

      if (insertError) {
        console.error("INSERT ERROR:", insertError);
        alert(insertError.message);
        return;
      }

      setImages((prev) => [
        {
          id: insertedRow.id,
          url: insertedRow.image_url,
          tags: parseTags(insertedRow.tags),
          tagInput: "",
        },
        ...prev,
      ]);
    } catch (error) {
      console.error("UPLOAD FLOW ERROR:", error);
      alert("Errore durante il caricamento");
    } finally {
      setLoading(false);
      e.target.value = "";
    }
  };

  const updateTagInput = (id: string, value: string) => {
    setImages((prev) =>
      prev.map((img) => (img.id === id ? { ...img, tagInput: value } : img))
    );
  };

  const addTag = async (id: string) => {
    const target = images.find((img) => img.id === id);
    if (!target) return;

    const cleanTag = target.tagInput.trim().toLowerCase();
    if (!cleanTag) return;

    if (target.tags.includes(cleanTag)) {
      setImages((prev) =>
        prev.map((img) => (img.id === id ? { ...img, tagInput: "" } : img))
      );
      return;
    }

    const nextTags = [...target.tags, cleanTag];

    try {
      const { error } = await supabase
        .from("Images")
        .update({ tags: stringifyTags(nextTags) })
        .eq("id", id);

      if (error) {
        console.error("ADD TAG ERROR:", error);
        alert(error.message);
        return;
      }

      setImages((prev) =>
        prev.map((img) =>
          img.id === id ? { ...img, tags: nextTags, tagInput: "" } : img
        )
      );
    } catch (error) {
      console.error("ADD TAG FLOW ERROR:", error);
    }
  };

  const removeTag = async (id: string, tagToRemove: string) => {
    const target = images.find((img) => img.id === id);
    if (!target) return;

    const nextTags = target.tags.filter((tag) => tag !== tagToRemove);

    try {
      const { error } = await supabase
        .from("Images")
        .update({ tags: stringifyTags(nextTags) })
        .eq("id", id);

      if (error) {
        console.error("REMOVE TAG ERROR:", error);
        alert(error.message);
        return;
      }

      setImages((prev) =>
        prev.map((img) => (img.id === id ? { ...img, tags: nextTags } : img))
      );
    } catch (error) {
      console.error("REMOVE TAG FLOW ERROR:", error);
    }
  };

  const removeImage = async (id: string) => {
    const target = images.find((img) => img.id === id);
    if (!target) return;

    try {
      const storagePath = getStoragePathFromUrl(target.url);

      const { error: dbError } = await supabase
        .from("Images")
        .delete()
        .eq("id", id);

      if (dbError) {
        console.error("DELETE DB ERROR:", dbError);
        alert(dbError.message);
        return;
      }

      if (storagePath) {
        const { error: storageError } = await supabase.storage
          .from("References")
          .remove([storagePath]);

        if (storageError) {
          console.error("DELETE STORAGE ERROR:", storageError);
        }
      }

      setImages((prev) => prev.filter((img) => img.id !== id));
    } catch (error) {
      console.error("REMOVE IMAGE FLOW ERROR:", error);
    }
  };

  const filteredImages = images.filter((img) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return img.tags.some((tag) => tag.toLowerCase().includes(q));
  });

  return (
    <main
      style={{
        minHeight: "100vh",
        backgroundColor: "#f7f4ef",
        padding: "40px 24px",
        fontFamily: "Arial, sans-serif",
      }}
    >
      <div
        style={{
          maxWidth: "1200px",
          margin: "0 auto",
        }}
      >
        <div style={{ marginBottom: "28px" }}>
          <p
            style={{
              margin: 0,
              fontSize: "12px",
              letterSpacing: "1.5px",
              textTransform: "uppercase",
              color: "#7a746b",
            }}
          >
            Libreria privata
          </p>

          <h1
            style={{
              marginTop: "10px",
              marginBottom: "10px",
              fontSize: "40px",
              lineHeight: 1.1,
              color: "#1f1f1f",
            }}
          >
            Archivio Architettura
          </h1>

          <p
            style={{
              margin: 0,
              color: "#5f5a52",
              fontSize: "16px",
              maxWidth: "700px",
            }}
          >
            Carica reference, aggiungi tag e ritrova rapidamente materiali,
            atmosfere, dettagli e soluzioni spaziali.
          </p>
        </div>

        <div
          style={{
            background: "white",
            border: "1px solid #e6e0d7",
            borderRadius: "18px",
            padding: "18px",
            marginBottom: "28px",
            boxShadow: "0 8px 24px rgba(0,0,0,0.04)",
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "12px",
              alignItems: "center",
            }}
          >
            <input
              placeholder="Cerca per tag..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                flex: "1 1 280px",
                minWidth: "240px",
                padding: "14px 16px",
                borderRadius: "12px",
                border: "1px solid #d7d0c6",
                fontSize: "15px",
                outline: "none",
              }}
            />

            <label
              style={{
                padding: "14px 18px",
                backgroundColor: "#2f2c28",
                color: "white",
                borderRadius: "12px",
                cursor: "pointer",
                fontSize: "14px",
                fontWeight: 600,
              }}
            >
              Carica immagine
              <input
                type="file"
                accept="image/*"
                onChange={handleUpload}
                style={{ display: "none" }}
              />
            </label>
          </div>

          {loading && (
            <p style={{ marginTop: "12px", color: "#6b655d" }}>
              Caricamento immagine...
            </p>
          )}

          {loadingImages && (
            <p style={{ marginTop: "12px", color: "#6b655d" }}>
              Carico archivio...
            </p>
          )}
        </div>

        <div
          style={{
            marginBottom: "18px",
            color: "#5f5a52",
            fontSize: "14px",
          }}
        >
          {filteredImages.length} immagini
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: "22px",
          }}
        >
          {filteredImages.map((img) => (
            <div
              key={img.id}
              style={{
                background: "white",
                border: "1px solid #e6e0d7",
                borderRadius: "20px",
                overflow: "hidden",
                boxShadow: "0 10px 30px rgba(0,0,0,0.05)",
              }}
            >
              <div
                style={{
                  width: "100%",
                  height: "320px",
                  overflow: "hidden",
                  backgroundColor: "#ece7df",
                  position: "relative",
                }}
              >
                <img
                  src={img.url}
                  alt=""
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    display: "block",
                  }}
                />

                <button
                  onClick={() => removeImage(img.id)}
                  style={{
                    position: "absolute",
                    top: "10px",
                    right: "10px",
                    background: "rgba(0,0,0,0.65)",
                    color: "white",
                    border: "none",
                    borderRadius: "10px",
                    padding: "8px 10px",
                    cursor: "pointer",
                  }}
                >
                  Elimina
                </button>
              </div>

              <div style={{ padding: "16px" }}>
                <div
                  style={{
                    display: "flex",
                    gap: "8px",
                    marginBottom: "14px",
                  }}
                >
                  <input
                    value={img.tagInput}
                    onChange={(e) => updateTagInput(img.id, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addTag(img.id);
                      }
                    }}
                    placeholder="Aggiungi tag..."
                    style={{
                      flex: 1,
                      padding: "12px 14px",
                      borderRadius: "10px",
                      border: "1px solid #d7d0c6",
                      fontSize: "14px",
                      outline: "none",
                    }}
                  />

                  <button
                    onClick={() => addTag(img.id)}
                    style={{
                      padding: "12px 14px",
                      borderRadius: "10px",
                      border: "none",
                      backgroundColor: "#7c5c52",
                      color: "white",
                      cursor: "pointer",
                      fontWeight: 600,
                    }}
                  >
                    Aggiungi
                  </button>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "8px",
                  }}
                >
                  {img.tags.length === 0 && (
                    <span style={{ color: "#8a847c", fontSize: "14px" }}>
                      Nessun tag
                    </span>
                  )}

                  {img.tags.map((tag) => (
                    <button
                      key={tag}
                      onClick={() => removeTag(img.id, tag)}
                      title="Clicca per rimuovere"
                      style={{
                        border: "1px solid #d9d1c7",
                        borderRadius: "999px",
                        padding: "8px 12px",
                        backgroundColor: "#f8f5f0",
                        color: "#3f3a34",
                        cursor: "pointer",
                        fontSize: "13px",
                      }}
                    >
                      #{tag}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}