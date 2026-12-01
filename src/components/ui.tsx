import type { ReactNode, AnchorHTMLAttributes } from 'react';
import { Link } from 'react-router-dom';
import { Button, type ButtonProps } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { TextInput, type TextInputProps } from '@astryxdesign/core/TextInput';

function RoutedAnchor({href, ...props}:AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <Link to={href || '/'} {...props}/>;
}

export function Action({className='',...props}:ButtonProps) {
  return <Button size="lg" {...props} className={`ui-action ${className}`}/>;
}

export function ActionLink({to,...props}:Omit<ButtonProps,'href'> & {to:string}) {
  return <Action {...props} href={to} as={RoutedAnchor}/>;
}

export function Field({className='',...props}:TextInputProps & {className?:string}) {
  return <div className={`ui-field ${className}`}><TextInput width="100%" size="lg" controlClassName="ui-field-control" {...props}/></div>;
}

export function Panel({children,className=''}:{children:ReactNode;className?:string}) {
  return <Card padding={0} className={`ui-panel ${className}`}>{children}</Card>;
}

export function PageHeading({eyebrow,title,description,icon,actions}:{eyebrow:string;title:string;description:string;icon?:ReactNode;actions?:ReactNode}) {
  return <header className="ui-page-heading">
    <div className="min-w-0"><div className="ui-eyebrow">{icon}{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>
    {actions&&<div className="ui-page-actions">{actions}</div>}
  </header>;
}
