import React from "react";
import { Link } from "react-router-dom";
import { InlineMath } from "react-katex";
import { Bookmark, ThumbsUp, ThumbsDown, MessageSquare } from "lucide-react";
import "katex/dist/katex.min.css";
import FollowButton from "../FollowButton";
import { LevelPeak } from "../Landscape";
import { getDisplayName } from "../../utils";
import { subjectLabel } from "../../navigation";
import { competitionLabel } from "../../competition";
import { useLanguage } from "../../context/LanguageContext";
import "./ProblemEntry.css";

// The list shows a short extract, so displayed formulas are set inline too.
const renderMathContent = (text) => (text || "").split(/(\$\$[\s\S]+?\$\$|\$[\s\S]+?\$)/g).map((part, index) => {
  if (part.length > 4 && part.startsWith("$$") && part.endsWith("$$")) return <InlineMath key={index} math={part.slice(2, -2)} />;
  if (part.length > 2 && part.startsWith("$") && part.endsWith("$")) return <InlineMath key={index} math={part.slice(1, -1)} />;
  return <span key={index}>{part}</span>;
});

// Browsers without Albanian date data fall back to English month names.
const sqMonths = ["janar", "shkurt", "mars", "prill", "maj", "qershor", "korrik", "gusht", "shtator", "tetor", "nëntor", "dhjetor"];
const shortDate = (value, sq) => {
  const date = new Date(value);
  return sq ? `${date.getDate()} ${sqMonths[date.getMonth()]} ${date.getFullYear()}` : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};

export default function ProblemCard({problem,activeTab,currentUser,voteData,bookmarkData,followStatus,onVote,onBookmark,onFollow,onUnfollow,problemHref,showFollow=true}) {
 const {lang}=useLanguage(), sq=lang==='sq';
 const href=problemHref||`/problem/${problem.id}?from=feed&tab=${activeTab}`;
 const vote=voteData[problem.id]||{}, saved=!!bookmarkData[problem.id]?.isBookmarked;
 const tags=(problem.tags||'').split(',').map(tag=>tag.trim()).filter(Boolean);
 return <article className="problem-entry"><div className="problem-entry__row">
  <div className="problem-entry__peak"><LevelPeak level={problem.competition_level} label={competitionLabel(problem.competition_level,lang)}/></div>
  <div className="problem-entry__body">
   <h2><Link to={href}>{renderMathContent(problem.title)}</Link></h2>
   <div className="problem-entry__statement">{renderMathContent(problem.description)}</div>
   {tags.length>0&&<p className="problem-entry__tags">{tags.join(', ')}</p>}
   <footer>
    <div className="problem-entry__reactions">
     <button aria-label={sq?'Pëlqej':'Like'} aria-pressed={vote.user_vote==='like'} onClick={()=>onVote(problem.id,'like')}><ThumbsUp size={17}/><span>{vote.like_count||0}</span></button>
     <button aria-label={sq?'Nuk më pëlqen':'Dislike'} aria-pressed={vote.user_vote==='dislike'} onClick={()=>onVote(problem.id,'dislike')}><ThumbsDown size={17}/><span>{vote.dislike_count||0}</span></button>
     <Link to={href+'#discussion'} aria-label={`${problem.comment_count||0} ${sq?'komente':'comments'}`}><MessageSquare size={17}/>{problem.comment_count||0}</Link>
    </div>
    <div className="problem-entry__credit">
     {problem.author?<Link to={currentUser?.id===problem.author.id?'/profile':`/user/${encodeURIComponent(problem.author.username)}`}>{getDisplayName(problem.author.username)}</Link>:<span>{sq?'Autor i panjohur':'Unknown author'}</span>}
     <time dateTime={problem.created_at}>{shortDate(problem.created_at,sq)}</time>
     {showFollow&&currentUser&&problem.author&&problem.author.id!==currentUser.id&&<FollowButton isFollowing={followStatus[problem.author.id]} onFollow={()=>onFollow(problem.author.id)} onUnfollow={()=>onUnfollow(problem.author.id)} size="sm" isDeletedUser={problem.author.username.startsWith('__deleted_user_')}/>}
    </div>
   </footer>
  </div>
  <ul className="problem-entry__facts">{[subjectLabel(problem.subject,lang),problem.level!=='Any Level'&&problem.level,problem.year].filter(Boolean).map((fact,index)=><li key={index}>{fact}</li>)}</ul>
  <button className="problem-entry__save" aria-label={saved?(sq?'Hiq nga të ruajturat':'Remove bookmark'):(sq?'Ruaj problemin':'Bookmark problem')} aria-pressed={saved} onClick={()=>onBookmark(problem.id)}><Bookmark size={21} fill={saved?'currentColor':'none'}/></button>
 </div></article>;
}
