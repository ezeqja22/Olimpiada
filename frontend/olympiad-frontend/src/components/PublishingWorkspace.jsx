import React from 'react';
import {Link} from 'react-router-dom';
import '../PublishingWorkspace.css';
/** Heading of a management page. Use `nested` where the page already has its own title. */
export function PublishingHeader({title,description,to,linkLabel,nested=false}){
 const Title=nested?'h2':'h1';
 return <header className="publishing-heading"><div><Title>{title}</Title>{description&&<p>{description}</p>}</div>{to&&<Link className="route-link" to={to}>{linkLabel}</Link>}</header>;
}
export function PublishingSection({id,title,description,children,className=''}){
 return <section id={id} className={('publishing-section '+className).trim()}><header><h2>{title}</h2>{description&&<p>{description}</p>}</header>{children}</section>;
}
