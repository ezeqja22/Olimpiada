/* eslint-disable react-hooks/exhaustive-deps */
// src/CreateProblem.jsx
import React, { useState, useEffect, useRef } from "react";
import axios from "axios";
import { useNavigate, useLocation } from "react-router-dom";
import MathEditor from "./MathEditor";
import VisualMathEditor from "./components/VisualMathEditor";
import "./MathEditor.css";
import "./ProblemWorkspace.css";
import RoutePage from "./components/RoutePage";
import { ProblemFields, ProblemPreview } from "./components/ProblemFields";
import { useLanguage } from "./context/LanguageContext";
import { useToast } from "./components/ToastProvider";

const API_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";

function CreateProblem() {
  const { lang } = useLanguage();
  const t = (sq, en) => (lang === "sq" ? sq : en);
  const location = useLocation();
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    title: "",
    description: "",
    subject: "",
    level: "",
    competition_level: "",
    year: "",
  });

  const [tags, setTags] = useState([""]);
  const [images, setImages] = useState([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showMathEditor, setShowMathEditor] = useState(false);
  const [mathEditorTarget, setMathEditorTarget] = useState(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [savedDraftId,setSavedDraftId]=useState(()=>new URLSearchParams(location.search).get("draft"));
  const savedSnapshot=useRef(null);
  const allowLeave=useRef(false);
  const [cursorIndex, setCursorIndex] = useState(null);
  const [isMobile, setIsMobile] = useState(false);

  const titleRef = useRef(null);
  const descriptionRef = useRef(null);
  const imageInputRef = useRef(null);

  const { showToast } = useToast();

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth <= 768);
    };

    checkMobile();
    window.addEventListener("resize", checkMobile);

    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  useEffect(() => {
    const urlParams = new URLSearchParams(location.search);
    const subjectParam = urlParams.get("subject");
    const draftId = urlParams.get("draft");

    if (subjectParam) {
      setFormData((prev) => ({
        ...prev,
        subject: ["Mathematics","Physics","Chemistry","Biology","Computer Science","Other"].find(s=>s.toLowerCase().replace(/\s+/g,"-")===subjectParam.toLowerCase().replace(/\s+/g,"-"))||subjectParam,
      }));
    }

    if (draftId) {
      loadDraft(draftId);
    }
  }, [location]);

  const snapshot = JSON.stringify({formData,tags});
  useEffect(()=>{if(savedSnapshot.current===null)savedSnapshot.current=snapshot;},[snapshot]);
  useEffect(()=>{
    const dirty=()=>!allowLeave.current&&(snapshot!==savedSnapshot.current||images.length>0);
    const before=e=>{if(dirty()){e.preventDefault();e.returnValue=""}};
    const link=e=>{const a=e.target.closest?.('a[href]');if(!a||a.target==='_blank'||e.ctrlKey||e.metaKey||!dirty())return;if(!window.confirm('You have unsaved changes. Leave this page?')){e.preventDefault();e.stopPropagation();}};
    window.addEventListener('beforeunload',before);document.addEventListener('click',link,true);
    return()=>{window.removeEventListener('beforeunload',before);document.removeEventListener('click',link,true)};
  },[snapshot,images]);
  const loadDraft = async (draftId) => {
    try {
      const token = localStorage.getItem("token");

      if (!token) {
        showToast("Please log in to load draft", "error");
        return;
      }

      const response = await axios.get(`${API_URL}/auth/drafts/${draftId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const draft = response.data;
      setSavedDraftId(draft.id);
      savedSnapshot.current=JSON.stringify({formData:{title:draft.title||"",description:draft.description||"",subject:draft.subject||"",level:draft.level||"",competition_level:draft.competition_level||"",year:draft.year?String(draft.year):""},tags:draft.tags?.split(",").map(t=>t.trim()).filter(Boolean)||[""]});

      setFormData({
        title: draft.title || "",
        description: draft.description || "",
        subject: draft.subject || "",
        level: draft.level || "",
        competition_level: draft.competition_level || "",
        year: draft.year ? draft.year.toString() : "",
      });

      if (draft.tags) {
        const draftTags = draft.tags
          .split(",")
          .map((tag) => tag.trim())
          .filter((tag) => tag);

        setTags(draftTags.length > 0 ? draftTags : [""]);
      }

      showToast(
        t("Drafti u hap. Përfundoje dhe publikoje kur të jesh gati.", "Draft loaded successfully! You can now finish and publish your problem."),
        "success",
      );
    } catch (error) {
      console.error("Error loading draft:", error);
      showToast(
        error.response?.data?.detail || t("Drafti nuk u hap", "Failed to load draft"),
        "error",
      );
    }
  };

  const getRedirectPath = () => {
    const searchParams = new URLSearchParams(location.search);
    const from = searchParams.get("from");

    if (from?.startsWith("/") && !from.startsWith("//") && !from.includes("\\")) {
      return from;
    }

    const subject = searchParams.get("subject");

    if (subject) {
      return `/subject/${encodeURIComponent(subject.toLowerCase().replace(/\s+/g,"-"))}`;
    }

    return "/feed";
  };

  const handleInputFocus = (e) => {
    e.currentTarget.style.borderColor = colors.primary;
    e.currentTarget.style.backgroundColor = "white";
    e.currentTarget.style.boxShadow = `0 0 0 3px ${colors.primary}20`;
  };

  const handleInputBlur = (e) => {
    e.currentTarget.style.borderColor = colors.gray[300];
    e.currentTarget.style.backgroundColor = colors.gray[50];
    e.currentTarget.style.boxShadow = "none";
  };

  const handleMathButtonEnter = (e) => {
    e.currentTarget.style.backgroundColor = `${colors.primary}10`;
    e.currentTarget.style.borderColor = colors.primary;
    e.currentTarget.style.color = colors.primary;
  };

  const handleMathButtonLeave = (e) => {
    e.currentTarget.style.backgroundColor = colors.gray[50];
    e.currentTarget.style.borderColor = colors.gray[300];
    e.currentTarget.style.color = colors.primary;
  };

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const openMathEditor = (target) => {
    let ref = null;

    if (target === "title") ref = titleRef.current;
    if (target === "description") ref = descriptionRef.current;

    if (ref) {
      setCursorIndex({
        start: ref.selectionStart,
        end: ref.selectionEnd,
      });
    }

    setMathEditorTarget(target);
    setShowMathEditor(true);
  };

  const handleMathInsert = (mathContent) => {
    if (mathEditorTarget && cursorIndex) {
      const text = formData[mathEditorTarget];

      const newText =
        text.slice(0, cursorIndex.start) +
        mathContent +
        text.slice(cursorIndex.end);

      setFormData({
        ...formData,
        [mathEditorTarget]: newText,
      });
    }

    closeMathEditor();
  };

  const closeMathEditor = () => {
    setShowMathEditor(false);
    setMathEditorTarget(null);
    setCursorIndex(null);
  };

  const handleTagChange = (index, value) => {
    const newTags = [...tags];
    newTags[index] = value;
    setTags(newTags);
  };

  const addTag = () => {
    if (tags.length < 5) {
      setTags([...tags, ""]);
    } else {
      showToast(t("Lejohen deri në 5 tema", "Up to 5 topics are allowed"), "error");
    }
  };

  const removeTag = (index) => {
    if (tags.length > 1) {
      setTags(tags.filter((_, i) => i !== index));
    }
  };

  const handleImageUpload = (event) => {
    const files = Array.from(event.target.files);

    if (files.length === 0) return;

    if (images.length + files.length > 10) {
      showToast(
        t("Lejohen deri në 10 figura", "Maximum 10 images allowed. Please select fewer images."),
        "error",
      );
      return;
    }

    const validFiles = files.filter((file) => {
      if (!file.type.startsWith("image/")) {
        showToast(`${file.name}: ${t("nuk është figurë", "not an image")}`, "error");
        return false;
      }

      return true;
    });

    setImages([...images, ...validFiles]);

    if (event.target) {
      event.target.value = "";
    }
  };

  const removeImage = (index) => {
    setImages(images.filter((_, i) => i !== index));
  };

  const handleSaveDraft = async () => {
    if (savingDraft) return;
    if (
      !formData.title.trim() ||
      !formData.description.trim() ||
      !formData.subject
    ) {
      showToast(
        t("Plotëso titullin, tekstin dhe lëndën për ta ruajtur si draft", "Please fill in at least title, description, and subject to save as draft"),
        "error",
      );
      return;
    }

    setSavingDraft(true);

    try {
      const token = localStorage.getItem("token");

      if (!token) {
        showToast(t("Hyr në llogari për të ruajtur draftin", "Please log in to save a draft"), "error");
        return;
      }

      const draftData = {
        title: formData.title,
        description: formData.description,
        subject: formData.subject,
        level: formData.level || "Any Level",
        competition_level: formData.competition_level || null,
        year: formData.year ? parseInt(formData.year) : null,
        tags: tags.filter((tag) => tag.trim()).join(", "),
      };

      const response = await axios({method:savedDraftId?"put":"post",url:`${API_URL}/auth/drafts${savedDraftId?"/"+savedDraftId:""}`,data:draftData,
        headers: { Authorization: `Bearer ${token}` },
      });

      setSavedDraftId(response.data.id);
      savedSnapshot.current=snapshot;
      showToast(images.length ? t("Teksti u ruajt si draft. Figurat nuk ruhen në draft: mbaje faqen hapur ose shtoji përsëri më vonë.", "Text draft saved. Selected images remain here for publishing; drafts do not store image files. Keep this page open or attach them again when reopening.") : t("Drafti u ruajt", "Draft saved successfully!"), images.length?"warning":"success");
    } catch (error) {
      console.error("Error saving draft:", error);
      showToast(
        error.response?.data?.detail || t("Drafti nuk u ruajt", "Failed to save draft"),
        "error",
      );
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const validTags = tags.filter((tag) => tag.trim() !== "");

      if (validTags.length > 5) {
        showToast(t("Lejohen deri në 5 tema", "Up to 5 topics are allowed"), "error");
        setLoading(false);
        return;
      }

      const token = localStorage.getItem("token");

      if (!token) {
        showToast(t("Hyr në llogari për të publikuar", "Please log in to create a problem"), "error");
        setLoading(false);
        return;
      }

      const requestData = {
        ...formData,
        level: formData.level || "Any Level",
        competition_level: formData.competition_level || null,
        tags: validTags.join(", "),
        year: formData.year ? parseInt(formData.year) : null,
      };

      const response = await axios.post(
        `${API_URL}/auth/problems/`,
        requestData,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      let imageUploadFailed = false;

      if (images.length > 0) {
        setUploadingImages(true);

        try {
          for (const file of images) {
            const imageFormData = new FormData();
            imageFormData.append("file", file);

            await axios.post(
              `${API_URL}/auth/problems/${response.data.id}/images`,
              imageFormData,
              {
                headers: {
                  Authorization: `Bearer ${token}`,
                  "Content-Type": "multipart/form-data",
                },
              },
            );
          }
        } catch (error) {
          console.error("Error uploading images:", error);
          console.error("Error response:", error.response?.data);
          console.error("Error status:", error.response?.status);
          imageUploadFailed = true;
        } finally {
          setUploadingImages(false);
        }
      }

      const urlParams = new URLSearchParams(location.search);
      const draftId = savedDraftId;

      if (draftId) {
        try {
          await axios.delete(`${API_URL}/auth/drafts/${draftId}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
        } catch (error) {
          console.error("Error deleting draft after publishing:", error);
        }
      }

      if (imageUploadFailed) {
        showToast(
          t("Problemi u publikua, por disa figura nuk u ngarkuan. Mund t'i shtosh duke ndryshuar problemin.", "Problem created successfully, but some images failed to upload. You can add them later by editing the problem."),
          "error",
        );
      } else {
        showToast(t("Problemi u publikua", "Problem created successfully!"), "success");
      }

      allowLeave.current=true;
      navigate(getRedirectPath());
    } catch (error) {
      showToast(
        t("Problemi nuk u publikua: ", "The problem was not published: ") +
          (error.response?.data?.detail || error.message),
        "error",
      );
    } finally {
      setLoading(false);
      setUploadingImages(false);
    }
  };

  return <RoutePage>
    <div className="route-wrap route-body problem-form-page">
      <h1>{savedDraftId ? t("Vazhdo draftin", "Continue your draft") : t("Shto një problem", "Add a problem")}</h1>
      <div className="problem-form-columns">
        <form className="route-form" onSubmit={handleSubmit}>
          <div className="route-field problem-title-field"><label htmlFor="problem-title">{t("Titulli", "Title")}</label>
            <div><input ref={titleRef} id="problem-title" name="title" value={formData.title} onChange={handleChange} required />
              <button type="button" className="route-button route-button--line" onClick={() => openMathEditor("title")}>{t("Formulë", "Formula")}</button></div></div>
          <div className="route-field">{t("Teksti i problemit", "Statement")}
            <VisualMathEditor value={formData.description} onChange={(description) => setFormData((prev) => ({ ...prev, description }))} placeholder={t("Shkruaj problemin dhe shto formulat me butonat sipër", "Write the problem and add formulas with the buttons above")} minHeight={260} /></div>
          <ProblemFields data={formData} onChange={(name, value) => setFormData((prev) => ({ ...prev, [name]: value }))} tags={tags} onTagChange={handleTagChange} onAddTag={addTag} onRemoveTag={removeTag} />
          <section className="problem-images-field"><h2>{t("Figura", "Figures")}</h2>
            <p className="route-note">{t("Deri në 10 figura që ndihmojnë të kuptohet problemi. Draftet nuk i ruajnë figurat.", "Up to 10 figures that help explain the problem. Drafts do not keep figures.")}</p>
            {images.length > 0 && <div className="problem-images">{images.map((file, index) => <figure key={`${file.name}-${index}`}><DraftImage file={file} /><figcaption>{file.name}</figcaption><button type="button" className="route-text-button" onClick={() => removeImage(index)} aria-label={`${t("Hiq figurën", "Remove figure")} ${index + 1}`}>{t("Hiq", "Remove")}</button></figure>)}</div>}
            <label className="route-button route-button--line problem-upload">{t("Shto figura", "Add figures")}<input ref={imageInputRef} type="file" multiple accept="image/*" onChange={handleImageUpload} /></label>
          </section>
          <div className="route-actions">
            <button type="submit" className="route-button" disabled={loading || uploadingImages}>{uploadingImages ? t("Duke ngarkuar figurat…", "Uploading figures…") : loading ? t("Duke publikuar…", "Publishing…") : t("Publiko", "Publish")}</button>
            <button type="button" className="route-button route-button--line" onClick={handleSaveDraft} disabled={savingDraft}>{savingDraft ? t("Duke ruajtur…", "Saving…") : t("Ruaj si draft", "Save as draft")}</button>
            <button type="button" className="route-text-button" onClick={() => navigate(-1)}>{t("Anulo", "Cancel")}</button>
          </div>
        </form>
        <ProblemPreview data={formData} />
      </div>
    </div>
    <MathEditor isOpen={showMathEditor} onClose={closeMathEditor} onInsert={handleMathInsert} />
  </RoutePage>;
}
function DraftImage({file}) {
 const [url,setUrl]=useState('');
 useEffect(()=>{const value=URL.createObjectURL(file);setUrl(value);return()=>URL.revokeObjectURL(value)},[file]);
 return <img src={url||undefined} alt={file.name}/>;
}

export default CreateProblem;
