import React from "react";
import { InlineMath, BlockMath } from "react-katex";
import "katex/dist/katex.min.css";
import { getUserInitial } from "../../utils";

export const renderMathContent = (text) => (text || "").split(/(\$\$[\s\S]+?\$\$|\$[\s\S]+?\$)/g).map((part, index) => {
  if (part.length > 4 && part.startsWith("$$") && part.endsWith("$$")) return <BlockMath key={index} math={part.slice(2, -2)} />;
  if (part.length > 2 && part.startsWith("$") && part.endsWith("$")) return <InlineMath key={index} math={part.slice(1, -1)} />;
  return <span key={index}>{part}</span>;
});

/** The two times are written separately when something is posted, so small differences are not edits. */
export const isEdited = (createdAt, updatedAt) => Boolean(createdAt && updatedAt) && new Date(updatedAt) - new Date(createdAt) > 2000;

/** Round picture of a member, or their initial. */
export const UserAvatar = ({ user, size = 42 }) => <span className="member-avatar" style={{ width: size, height: size, fontSize: size * 0.4 }}>
  {user?.profile_picture ? <img src={user.profile_picture} alt="" loading="lazy" /> : getUserInitial(user?.username)}
</span>;
