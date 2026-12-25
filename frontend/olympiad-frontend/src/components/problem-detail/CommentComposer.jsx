import React from "react";
import ImageUpload from "../ImageUpload";
import { useLanguage } from "../../context/LanguageContext";
import "./CommentComposer.css";

export default function CommentComposer({ onSubmit, editCommentRef, newComment, setNewComment, commentImages, setCommentImages, imageResetKey, openCommentMathEditor, openImageModal, commentImageUrls }) {
  const { lang } = useLanguage(), sq = lang === "sq";
  const isDisabled = !newComment.trim() && commentImages.length === 0;
  return (
    <form className="discussion-composer" onSubmit={onSubmit}>
      <div className="discussion-composer__identity">
        <label htmlFor="problem-discussion-text">{sq ? "Shto zgjidhjen ose pyetjen tënde" : "Add your solution or question"}</label>
      </div>
      <div className="discussion-composer__writing">
        <textarea id="problem-discussion-text" ref={editCommentRef} value={newComment} onChange={event => setNewComment(event.target.value)} />
        {commentImages.length > 0 && <div className="discussion-composer__images">
          {commentImages.map((image, index) => <div key={image.id || index}>
            <button type="button" onClick={() => openImageModal(index, commentImageUrls)} aria-label={`${sq ? "Hap figurën" : "Open figure"} ${index + 1}`}><img src={image.preview || image.cloudinaryUrl} alt={image.name || `${sq ? "Figura" : "Figure"} ${index + 1}`} /></button>
            <button type="button" className="discussion-composer__remove" aria-label={`${sq ? "Hiq figurën" : "Remove figure"} ${index + 1}`} onClick={() => setCommentImages(previous => previous.filter((_, position) => position !== index))}>{sq ? "Hiq" : "Remove"}</button>
          </div>)}
        </div>}
        <div className="discussion-composer__toolbar">
          <div className="discussion-composer__tools">
            <button type="button" onClick={openCommentMathEditor}>{sq ? "Simbole" : "Symbols"}</button>
            <ImageUpload images={commentImages} onImagesChange={setCommentImages} maxImages={5} resetTrigger={imageResetKey} previews={false} />
          </div>
          <button type="submit" disabled={isDisabled}>{sq ? "Dërgo" : "Send"}</button>
        </div>
      </div>
    </form>
  );
}
