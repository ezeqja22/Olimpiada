/* Clean minimal ProblemDetail page replacement - V3 */
/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable no-unused-vars */
/* eslint-disable jsx-a11y/img-redundant-alt */
import React, { useEffect, useRef, useState } from "react";
import { Link, useParams, useNavigate, useLocation } from "react-router-dom";
import axios from "axios";
import MathEditor from "./MathEditor";
import "./MathEditor.css";
import "./ProblemReading.css";
import { isEdited, renderMathContent, UserAvatar } from "./components/problem-detail/commentUi";
import { shortDate } from "./dates";
import RoutePage, { BackLink } from "./components/RoutePage";
import { ProblemFields, ProblemPreview } from "./components/ProblemFields";
import { LevelPeak } from "./components/Landscape";
import { ThumbsUp, ThumbsDown } from "lucide-react";
import { subjectLabel } from "./navigation";
import { getDisplayName } from "./utils";
import ImageViewer from "./components/ImageViewer";
import ReportModal from "./ReportModal";
import { useFeatureSettings } from "./hooks/useFeatureSettings";
import { useAuth } from "./context/AuthContext";
import CommentComposer from "./components/problem-detail/CommentComposer";
import CommentThread from "./components/problem-detail/CommentThread";
import { useToast } from "./components/ToastProvider";
import { useConfirm } from "./components/ConfirmProvider";
import { competitionLabel } from "./competition";
import { useLanguage } from "./context/LanguageContext";
import { openPicture } from "./WeeklyFiles";

const API_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";

function ProblemDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { currentUser } = useAuth();

  const { checkFeatureEnabled, showFeatureDisabledAlert } =
    useFeatureSettings();

  const [problem, setProblem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState("");
  const [commentImages, setCommentImages] = useState([]);
  const [imageResetKey, setImageResetKey] = useState(0);
  const [voteStatus, setVoteStatus] = useState({
    user_vote: null,
    like_count: 0,
    dislike_count: 0,
  });
  const [voteLoading, setVoteLoading] = useState(false);
  const [editingComment, setEditingComment] = useState(null);
  const [editText, setEditText] = useState("");
  const [replyingTo, setReplyingTo] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [replyImages, setReplyImages] = useState([]);
  const { lang } = useLanguage();
  const t = (sq, en) => (lang === "sq" ? sq : en);
  const [related, setRelated] = useState([]);
  const [editingProblem, setEditingProblem] = useState(false);
  const [editProblemData, setEditProblemData] = useState({
    title: "",
    description: "",
    subject: "",
    level: "",
    competition_level: "",
    year: "",
  });
  const [editTags, setEditTags] = useState([""]);
  const [problemImages, setProblemImages] = useState([]);
  // Figures added to the weekly problem are managed with the week, not here.
  const [weeklyImages, setWeeklyImages] = useState([]);
  useEffect(() => () => weeklyImages.forEach((address) => URL.revokeObjectURL(address)), [weeklyImages]);
  const shownImages = [...problemImages, ...weeklyImages];
  const [showMathEditor, setShowMathEditor] = useState(false);
  const [mathEditorTarget, setMathEditorTarget] = useState(null);
  const [cursorIndex, setCursorIndex] = useState(null);
  const [showCommentMathEditor, setShowCommentMathEditor] = useState(false);
  const [showImageModal, setShowImageModal] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [modalImages, setModalImages] = useState([]);
  const [isTextareaFocused, setIsTextareaFocused] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportTarget, setReportTarget] = useState(null);

  const editTitleRef = useRef(null);
  const editDescriptionRef = useRef(null);
  const editCommentRef = useRef(null);
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const getSmartFallbackPath = () => {
    const urlParams = new URLSearchParams(location.search);
    const from = urlParams.get("from");
    const tab = urlParams.get("tab");
    const subject = urlParams.get("subject");
    const searchQuery = urlParams.get("q");
    const searchTab = urlParams.get("searchTab");

    if (from === "feed" && tab) return `/feed?tab=${tab}`;
    if (from === "/profile") return "/profile";

    if (from === "search" && searchQuery) {
      let searchPath = `/search?q=${encodeURIComponent(searchQuery)}`;
      if (searchTab) searchPath += `&tab=${searchTab}`;
      return searchPath;
    }

    if (from === "subject" && subject) {
      return `/subject/${encodeURIComponent(subject)}`;
    }

    if (from === "forum" && urlParams.get("forumId")) {
      return `/forum/${urlParams.get("forumId")}`;
    }

    if (from === "user" && urlParams.get("username")) {
      return `/user/${encodeURIComponent(urlParams.get("username"))}`;
    }

    return "/feed";
  };

  const openAuthorProfile = (author) => {
    if (!author?.username) return;

    if (currentUser && author.id === currentUser.id) {
      navigate("/profile");
    } else {
      navigate(`/user/${author.username}`);
    }
  };

  const sortComments = (commentList) => {
    return [...commentList].sort((a, b) => {
      if (a.is_solution && !b.is_solution) return -1;
      if (!a.is_solution && b.is_solution) return 1;
      return new Date(b.created_at) - new Date(a.created_at);
    });
  };

  const removeCommentFromTree = (commentList, commentId) => {
    return commentList
      .filter((comment) => comment.id !== commentId)
      .map((comment) => ({
        ...comment,
        replies: comment.replies
          ? removeCommentFromTree(comment.replies, commentId)
          : [],
      }));
  };

  const updateCommentInTree = (commentList, commentId, updater) => {
    return commentList.map((comment) => {
      if (comment.id === commentId) return updater(comment);

      return {
        ...comment,
        replies: comment.replies
          ? updateCommentInTree(comment.replies, commentId, updater)
          : [],
      };
    });
  };

  const fetchProblem = async () => {
    try {
      const token = localStorage.getItem("token");

      const response = await axios.get(`${API_URL}/auth/problems/id/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      setProblem(response.data);

      try {
        await axios.post(
          `${API_URL}/auth/problems/${id}/view`,
          {},
          { headers: { Authorization: `Bearer ${token}` } },
        );
      } catch {
        // View count error is non-critical.
      }

      try {
        const imagesResponse = await axios.get(
          `${API_URL}/auth/problems/${id}/images`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        setProblemImages(imagesResponse.data.images || []);
        const pictures = await Promise.allSettled((imagesResponse.data.weekly_pictures || []).map(openPicture));
        setWeeklyImages(pictures.filter((picture) => picture.status === "fulfilled").map((picture) => picture.value));
      } catch {
        setProblemImages([]);
        setWeeklyImages([]);
      }
    } catch (error) {
      console.error("Error fetching problem:", error);

      if (error.response?.status === 403) {
        showToast(
          t("Nuk je anëtar i këtij forumi.", "Access denied: You are not a member of this forum."),
          "error",
        );
        navigate("/forums");
      }
    } finally {
      setLoading(false);
    }
  };

  const fetchComments = async () => {
    try {
      const token = localStorage.getItem("token");

      const response = await axios.get(
        `${API_URL}/auth/problems/${id}/comments`,
        { headers: { Authorization: `Bearer ${token}` } },
      );

      setComments(sortComments(response.data || []));
    } catch (error) {
      console.error("Error fetching comments:", error);
    }
  };

  const fetchVoteStatus = async () => {
    try {
      const token = localStorage.getItem("token");

      const response = await axios.get(
        `${API_URL}/auth/problems/${id}/vote-status`,
        { headers: { Authorization: `Bearer ${token}` } },
      );

      setVoteStatus(response.data);
    } catch (error) {
      console.error("Error fetching vote status:", error);
    }
  };

  const handleVote = async (voteType) => {
    if (!checkFeatureEnabled("voting_enabled")) {
      showFeatureDisabledAlert("Voting");
      return;
    }

    setVoteLoading(true);

    try {
      const token = localStorage.getItem("token");

      const response = await axios.post(
        `${API_URL}/auth/problems/${id}/vote`,
        { vote_type: voteType },
        { headers: { Authorization: `Bearer ${token}` } },
      );

      setVoteStatus(response.data);
    } catch (error) {
      console.error("Error voting:", error);
    } finally {
      setVoteLoading(false);
    }
  };

  const uploadCommentImages = async (images) => {
    if (!images || images.length === 0) return [];

    const token = localStorage.getItem("token");

    const uploadPromises = images.map(async (imageData) => {
      const formData = new FormData();
      formData.append("file", imageData.file);

      const uploadResponse = await axios.post(
        `${API_URL}/auth/problems/${id}/comment-images`,
        formData,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "multipart/form-data",
          },
        },
      );

      return uploadResponse.data.url;
    });

    return await Promise.all(uploadPromises);
  };

  const handleSubmitComment = async (event) => {
    event.preventDefault();

    if (!newComment.trim() && commentImages.length === 0) return;

    if (!checkFeatureEnabled("comments_enabled")) {
      showFeatureDisabledAlert("Comments");
      return;
    }

    try {
      const token = localStorage.getItem("token");
      const imageUrls = await uploadCommentImages(commentImages);

      await axios.post(
        `${API_URL}/auth/problems/${id}/comments`,
        { text: newComment, images: imageUrls },
        { headers: { Authorization: `Bearer ${token}` } },
      );

      await fetchComments();
      setNewComment("");
      setCommentImages([]);
      setImageResetKey((previous) => previous + 1);
    } catch (error) {
      console.error("Error adding comment:", error);
      showToast(`${t("Komenti nuk u shtua: ", "Error adding comment: ")}${error.response?.data?.detail || error.message}`, "error");
    }
  };

  const handleSubmitReply = async (parentCommentId) => {
    if (!replyText.trim() && replyImages.length === 0) return;

    if (!checkFeatureEnabled("comments_enabled")) {
      showFeatureDisabledAlert("Comments");
      return;
    }

    try {
      const token = localStorage.getItem("token");
      const imageUrls = await uploadCommentImages(replyImages);

      await axios.post(
        `${API_URL}/auth/problems/${id}/comments`,
        {
          text: replyText,
          parent_comment_id: parentCommentId,
          images: imageUrls,
        },
        { headers: { Authorization: `Bearer ${token}` } },
      );

      await fetchComments();
      setReplyText("");
      setReplyImages([]);
      setReplyingTo(null);
    } catch (error) {
      console.error("Error adding reply:", error);
      showToast(`${t("Përgjigjja nuk u shtua: ", "Error adding reply: ")}${error.response?.data?.detail || error.message}`, "error");
    }
  };

  const handleEditComment = (comment) => {
    setEditingComment(comment.id);
    setEditText(comment.text || "");
  };

  const handleSaveEdit = async (commentId) => {
    if (!editText.trim()) return;

    try {
      const token = localStorage.getItem("token");

      const response = await axios.put(
        `${API_URL}/auth/problems/${id}/comments/${commentId}`,
        { text: editText },
        { headers: { Authorization: `Bearer ${token}` } },
      );

      setComments((previous) =>
        updateCommentInTree(previous, commentId, (comment) => ({
          ...comment,
          ...response.data,
          replies: comment.replies || [],
        })),
      );

      setEditingComment(null);
      setEditText("");
    } catch (error) {
      console.error("Error updating comment:", error);
    }
  };

  const handleCancelEdit = () => {
    setEditingComment(null);
    setEditText("");
  };

  const handleDeleteComment = async (commentId) => {
    const confirmed = await confirm({
      title: t("Ta fshij komentin?", "Delete comment?"),
      message: t("Komenti nuk mund të rikthehet.", "Are you sure you want to delete this comment?"),
      confirmText: t("Fshi", "Delete"),
      cancelText: t("Anulo", "Cancel"),
      variant: "danger",
    });
    if (!confirmed) return;

    try {
      const token = localStorage.getItem("token");

      await axios.delete(
        `${API_URL}/auth/problems/${id}/comments/${commentId}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );

      setComments((previous) => removeCommentFromTree(previous, commentId));
    } catch (error) {
      console.error("Error deleting comment:", error);
    }
  };

  const handleReportComment = (comment) => {
    setReportTarget({
      type: "comment",
      id: comment.id,
      user: comment.author,
    });
    setShowReportModal(true);
  };

  const handleMarkAsSolution = async (commentId) => {
    try {
      const token = localStorage.getItem("token");

      const response = await axios.put(
        `${API_URL}/auth/problems/${id}/comments/${commentId}/solution`,
        {},
        { headers: { Authorization: `Bearer ${token}` } },
      );

      setComments((previous) => {
        const updated = updateCommentInTree(previous, commentId, (comment) => ({
          ...comment,
          is_solution: response.data.is_solution,
        }));

        return sortComments(updated);
      });
    } catch (error) {
      console.error("Error marking comment as solution:", error);
    }
  };

  const handleEditProblem = () => {
    if (!problem) return;

    setEditingProblem(true);
    setEditProblemData({
      title: problem.title || "",
      description: problem.description || "",
      subject: problem.subject || "",
      level: problem.level || "Any Level",
      competition_level: problem.competition_level || "",
      year: problem.year || "",
    });

    const existingTags = problem.tags
      ? problem.tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
      : [""];

    setEditTags(existingTags.length > 0 ? existingTags : [""]);
  };

  const handleEditTagChange = (index, value) => {
    setEditTags((previous) => {
      const next = [...previous];
      next[index] = value;
      return next;
    });
  };

  const addEditTag = () => {
    if (editTags.length >= 5) {
      showToast(t("Lejohen deri në 5 tema", "Maximum 5 tags allowed"), "error");
      return;
    }

    setEditTags((previous) => [...previous, ""]);
  };

  const removeEditTag = (index) => {
    if (editTags.length <= 1) return;
    setEditTags((previous) => previous.filter((_, i) => i !== index));
  };

  const handleSaveProblem = async () => {
    if (!editProblemData.title.trim() || !editProblemData.description.trim()) {
      return;
    }

    try {
      const validTags = editTags.filter((tag) => tag.trim() !== "");

      if (validTags.length > 5) {
        showToast(t("Lejohen deri në 5 tema", "Maximum 5 tags allowed"), "error");
        return;
      }

      const token = localStorage.getItem("token");

      const requestData = {
        ...editProblemData,
        competition_level: editProblemData.competition_level || null,
        tags: validTags.join(", "),
        year: editProblemData.year ? parseInt(editProblemData.year, 10) : null,
      };

      const response = await axios.put(
        `${API_URL}/auth/problems/${id}`,
        requestData,
        { headers: { Authorization: `Bearer ${token}` } },
      );

      setProblem((previous) => ({
        ...previous,
        ...response.data,
        author: previous.author,
        created_at: previous.created_at,
      }));

      setEditingProblem(false);
    } catch (error) {
      console.error("Error updating problem:", error);
      showToast(
        `${t("Problemi nuk u ruajt: ", "Error updating problem: ")}${
          error.response?.data?.detail || error.message
        }`,
        "error",
      );
    }
  };

  const handleCancelProblemEdit = () => {
    setEditingProblem(false);
    setEditProblemData({
      title: "",
      description: "",
      subject: "",
      level: "",
      competition_level: "",
      year: "",
    });
    setEditTags([""]);
  };

  const handleDeleteProblem = async () => {
    const confirmed = await confirm({
      title: t("Ta fshij problemin?", "Delete problem?"),
      message:
        t("Bashkë me të fshihen edhe komentet dhe vlerësimet.", "Are you sure you want to delete this problem? This will also delete all comments and votes."),
      confirmText: t("Fshi", "Delete"),
      cancelText: t("Anulo", "Cancel"),
      variant: "danger",
    });
    if (!confirmed) return;

    try {
      const token = localStorage.getItem("token");

      await axios.delete(`${API_URL}/auth/problems/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      navigate(getSmartFallbackPath());
    } catch (error) {
      console.error("Error deleting problem:", error);
      showToast(t("Problemi nuk u fshi. Provo përsëri.", "Error deleting problem. Please try again."), "error");
    }
  };

  const handleDeleteProblemImage = async (image) => {
    try {
      const token = localStorage.getItem("token");

      await axios.delete(
        `${API_URL}/auth/problems/${id}/images/${encodeURIComponent(image)}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );

      await fetchProblem();
    } catch (error) {
      console.error("Error deleting image:", error);
      showToast(
        `${t("Figura nuk u fshi: ", "Error deleting image: ")}${error.response?.data?.detail || error.message}`,
        "error",
      );
    }
  };

  const handleUploadProblemImages = async (event) => {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    if (problemImages.length + files.length > 10) {
      showToast(
        t("Lejohen deri në 10 figura", "Maximum 10 images allowed. Please select fewer images."),
        "error",
      );
      return;
    }

    try {
      const token = localStorage.getItem("token");

      for (const file of files) {
        if (!file.type.startsWith("image/")) {
          showToast(`${file.name}: ${t("nuk është figurë", "not an image")}`, "error");
          continue;
        }

        const formData = new FormData();
        formData.append("file", file);

        await axios.post(`${API_URL}/auth/problems/${id}/images`, formData, {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "multipart/form-data",
          },
        });
      }

      event.target.value = "";
      await fetchProblem();
    } catch (error) {
      console.error("Error uploading images:", error);
      showToast(
        `${t("Figurat nuk u ngarkuan: ", "Error uploading images: ")}${error.response?.data?.detail || error.message}`,
        "error",
      );
    }
  };

  const openMathEditor = (target) => {
    let ref = null;
    if (target === "title") ref = editTitleRef.current;
    if (target === "description") ref = editDescriptionRef.current;

    if (ref) {
      setCursorIndex({
        start: ref.selectionStart,
        end: ref.selectionEnd,
      });
    }

    setMathEditorTarget(target);
    setShowMathEditor(true);
  };

  const closeMathEditor = () => {
    setShowMathEditor(false);
    setMathEditorTarget(null);
    setCursorIndex(null);
  };

  const handleMathInsert = (mathContent) => {
    if (mathEditorTarget && cursorIndex) {
      const text = editProblemData[mathEditorTarget] || "";
      const newText =
        text.slice(0, cursorIndex.start) +
        mathContent +
        text.slice(cursorIndex.end);

      setEditProblemData((previous) => ({
        ...previous,
        [mathEditorTarget]: newText,
      }));
    }

    closeMathEditor();
  };

  const openCommentMathEditor = () => {
    setShowCommentMathEditor(true);
  };

  const closeCommentMathEditor = () => {
    setShowCommentMathEditor(false);
  };

  const handleCommentMathInsert = (mathContent) => {
    const target = editCommentRef.current;

    if (target) {
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const newText =
        newComment.substring(0, start) +
        mathContent +
        newComment.substring(end);

      setNewComment(newText);

      setTimeout(() => {
        const newPosition = start + mathContent.length;
        target.setSelectionRange(newPosition, newPosition);
        target.focus();
      }, 0);
    }

    setShowCommentMathEditor(false);
  };

  const openImageModal = (index, images) => {
    setCurrentImageIndex(index);
    setModalImages(images || []);
    setShowImageModal(true);
  };

  useEffect(() => {
    fetchProblem();
    fetchComments();
    fetchVoteStatus();
  }, [id]);

  // A few more problems of the same subject. The page is complete without them.
  useEffect(() => {
    setRelated([]);
    if (!problem?.subject) return undefined;
    let active = true;
    axios.get(`${API_URL}/auth/search/advanced`, { params: { subjects: problem.subject, limit: 6 }, headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } })
      .then(({ data }) => { if (active) setRelated((data.problems || []).filter((item) => item.id !== problem.id).slice(0, 4)); })
      .catch(() => {});
    return () => { active = false; };
  }, [problem?.id, problem?.subject]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden) fetchComments();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  if (loading) {
    return <RoutePage><div className="route-wrap route-body"><p role="status">{t("Duke ngarkuar…", "Loading…")}</p></div></RoutePage>;
  }

  if (!problem) {
    return <RoutePage><div className="route-wrap route-body problem-missing">
      <h1>{t("Ky problem nuk u gjet", "This problem was not found")}</h1>
      <p>{t("Mund të jetë fshirë ose nuk ke leje ta shohësh.", "It may have been deleted, or you may not be allowed to see it.")}</p>
      <Link className="route-button" to="/feed">{t("Shko te problemet", "Go to the problems")}</Link>
    </div></RoutePage>;
  }

  const canManageProblem =
    currentUser &&
    (currentUser.id === problem.author_id ||
      currentUser.role === "admin" ||
      currentUser.role === "moderator");

  const commentImageUrls = commentImages.map(
    (image) => image.cloudinaryUrl || image.preview,
  );

  const tagList = (problem.tags || "").split(",").map((tag) => tag.trim()).filter(Boolean);
  const facts = [subjectLabel(problem.subject, lang), problem.level !== "Any Level" && problem.level, problem.year].filter(Boolean);

  return (
    <RoutePage>
      <div className="route-wrap route-body problem-page">
        {editingProblem ? (
          <section className="problem-form-page">
            <h1>{t("Ndrysho problemin", "Edit the problem")}</h1>
            <div className="problem-form-columns">
              <div className="route-form">
                <div className="route-field problem-title-field"><label htmlFor="edit-problem-title">{t("Titulli", "Title")}</label>
                  <div><input id="edit-problem-title" ref={editTitleRef} value={editProblemData.title} onChange={e=>setEditProblemData(previous=>({...previous,title:e.target.value}))}/>
                    <button type="button" className="route-button route-button--line" onClick={()=>openMathEditor('title')}>{t("Simbole", "Symbols")}</button></div></div>
                <div className="route-field"><label htmlFor="edit-problem-description">{t("Teksti i problemit", "Statement")}</label>
                  <textarea id="edit-problem-description" ref={editDescriptionRef} value={editProblemData.description} onChange={e=>setEditProblemData(previous=>({...previous,description:e.target.value}))} rows={12}/>
                  <button type="button" className="route-text-button" onClick={()=>openMathEditor('description')}>{t("Shto simbole matematike", "Add mathematical symbols")}</button></div>
                <ProblemFields idPrefix="edit-problem" data={editProblemData} onChange={(name, value)=>setEditProblemData(previous=>({...previous,[name]:value}))} tags={editTags} onTagChange={handleEditTagChange} onAddTag={addEditTag} onRemoveTag={removeEditTag}/>
                <section className="problem-images-field"><h2>{t("Figura", "Figures")} <small>{problemImages.length}/10</small></h2>
                  <p className="route-note">{t("Ndryshimet e figurave ruhen menjëherë.", "Changes to figures are saved at once.")}</p>
                  {problemImages.length>0&&<div className="problem-images">{problemImages.map((image,index)=><figure key={`${image}-${index}`}><img src={image} alt={`${t("Figura", "Figure")} ${index+1}`}/><button type="button" className="route-text-button" onClick={()=>handleDeleteProblemImage(image)} aria-label={`${t("Hiq figurën", "Remove figure")} ${index+1}`}>{t("Hiq", "Remove")}</button></figure>)}</div>}
                  {problemImages.length<10&&<label className="route-button route-button--line problem-upload">{t("Shto figura", "Add figures")}<input type="file" multiple accept="image/*" onChange={handleUploadProblemImages} id="edit-problem-images"/></label>}
                </section>
                <div className="route-actions"><button type="button" className="route-button" onClick={handleSaveProblem}>{t("Ruaj ndryshimet", "Save changes")}</button><button type="button" className="route-button route-button--line" onClick={handleCancelProblemEdit}>{t("Anulo", "Cancel")}</button></div>
              </div>
              <ProblemPreview data={editProblemData}/>
            </div>
          </section>
        ) : <>
          <BackLink to={getSmartFallbackPath()}>{t("Kthehu te problemet", "Back to problems")}</BackLink>
          <article className={shownImages.length ? "problem-sheet problem-sheet--figure" : "problem-sheet"}>
            <div className="problem-sheet__text">
              <h1>{renderMathContent(problem.title)}</h1>
              <p className="problem-sheet__facts">{facts.join(", ")}</p>
              <div className="problem-sheet__statement">{renderMathContent(problem.description)}</div>
              {tagList.length > 0 && <p className="route-note">{t("Temat", "Topics")}: {tagList.join(", ")}</p>}
            </div>
            {shownImages.length > 0 && <div className="problem-sheet__figures">
              {shownImages.map((image, index) => <button type="button" key={`${image}-${index}`} onClick={() => openImageModal(index, shownImages)} aria-label={`${t("Hap figurën", "Open figure")} ${index + 1}`}>
                <img src={image} alt={`${t("Figura", "Figure")} ${index + 1}`} loading="lazy" />
              </button>)}
            </div>}
          </article>
          <div className="problem-bar">
            <section aria-label={t("Vlerëso problemin", "Rate the problem")}>
              <button type="button" onClick={() => handleVote("like")} disabled={voteLoading} aria-label={t("Pëlqej", "Like")} aria-pressed={voteStatus.user_vote === "like"}><ThumbsUp size={18} aria-hidden="true"/>{voteStatus.like_count || 0}</button>
              <button type="button" onClick={() => handleVote("dislike")} disabled={voteLoading} aria-label={t("Nuk më pëlqen", "Dislike")} aria-pressed={voteStatus.user_vote === "dislike"}><ThumbsDown size={18} aria-hidden="true"/>{voteStatus.dislike_count || 0}</button>
            </section>
            {problem.author && <button type="button" className="problem-bar__author" onClick={() => openAuthorProfile(problem.author)}><UserAvatar user={problem.author} size={36} />{getDisplayName(problem.author.username)}</button>}
            <time dateTime={problem.created_at}>{shortDate(problem.created_at, lang)}{isEdited(problem.created_at, problem.updated_at) ? t(", ndryshuar", ", edited") : ""}</time>
            {canManageProblem && <div className="problem-bar__manage">
              <button type="button" className="route-text-button" onClick={handleEditProblem}>{t("Ndrysho", "Edit")}</button>
              <button type="button" className="route-text-button route-text-button--danger" onClick={handleDeleteProblem}>{t("Fshi", "Delete")}</button>
            </div>}
          </div>
        </>}

        <div className="route-columns">
        <section id="discussion" className="problem-discussion">
          <h2>{t("Zgjidhje dhe komente", "Solutions and comments")} <small>{comments.length}</small></h2>
          <CommentComposer
            onSubmit={handleSubmitComment}
            editCommentRef={editCommentRef}
            newComment={newComment}
            setNewComment={setNewComment}
            commentImages={commentImages}
            setCommentImages={setCommentImages}
            imageResetKey={imageResetKey}
            openCommentMathEditor={openCommentMathEditor}
            openImageModal={openImageModal}
            commentImageUrls={commentImageUrls}
          />

          {comments.length === 0 ? (
            <p>{t("Ende s'ka komente. Shkruaj një ide ose një pyetje.", "No comments yet. Write an idea or a question.")}</p>
          ) : (
            <div className="problem-comments">
              {comments.map((comment) => (
                <CommentThread
                  key={comment.id}
                  comment={comment}
                  currentUser={currentUser}
                  problem={problem}
                  onOpenAuthor={openAuthorProfile}
                  onEditComment={handleEditComment}
                  onDeleteComment={handleDeleteComment}
                  onMarkAsSolution={handleMarkAsSolution}
                  replyingTo={replyingTo}
                  setReplyingTo={setReplyingTo}
                  replyText={replyText}
                  setReplyText={setReplyText}
                  replyImages={replyImages}
                  setReplyImages={setReplyImages}
                  onSubmitReply={handleSubmitReply}
                  onReportComment={handleReportComment}
                  setCurrentImageIndex={setCurrentImageIndex}
                  setModalImages={setModalImages}
                  setShowImageModal={setShowImageModal}
                  editingCommentId={editingComment}
                  editText={editText}
                  setEditText={setEditText}
                  onSaveEdit={handleSaveEdit}
                  onCancelEdit={handleCancelEdit}
                />
              ))}
            </div>
          )}
        </section>
        {related.length > 0 && <aside className="route-aside"><section><h2>{t("Vazhdo me", "Continue with")}</h2>
          <ul className="route-rows problem-related">{related.map((item) => <li key={item.id}><Link to={`/problem/${item.id}`}><LevelPeak level={item.competition_level} label={competitionLabel(item.competition_level, lang)}/><span>{renderMathContent(item.title)}</span></Link></li>)}</ul></section></aside>}
        </div>

        <MathEditor
          isOpen={showMathEditor}
          onClose={closeMathEditor}
          onInsert={(symbol) => handleMathInsert(symbol)}
          initialValue=""
        />

        <MathEditor
          isOpen={showCommentMathEditor}
          onClose={closeCommentMathEditor}
          onInsert={handleCommentMathInsert}
          initialValue=""
        />

        {showImageModal && modalImages.length > 0 && <ImageViewer images={modalImages} index={currentImageIndex} onIndex={setCurrentImageIndex} onClose={() => setShowImageModal(false)} />}

        {showReportModal && reportTarget && (
          <ReportModal
            isOpen={showReportModal}
            onClose={() => {
              setShowReportModal(false);
              setReportTarget(null);
            }}
            reportType={reportTarget.type}
            targetId={reportTarget.id}
            targetUser={reportTarget.user}
          />
        )}
      </div>
    </RoutePage>
  );
}

export default ProblemDetail;
