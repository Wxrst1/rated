import type { ReactNode } from 'react';
import { TabList, Tab } from '@astryxdesign/core/TabList';

export default function SectionTabs({label,value,onChange,items,className=''}:{label:string;value:string;onChange:(value:string)=>void;items:{value:string;label:string;icon?:ReactNode}[];className?:string}) {
  return <TabList aria-label={label} value={value} onChange={onChange} size="lg" className={`ui-tabs ${className}`}>
    {items.map(item=><Tab key={item.value} {...item}/>)}
  </TabList>;
}
