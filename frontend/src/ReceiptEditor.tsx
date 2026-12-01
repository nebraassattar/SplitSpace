import { useEffect, useRef, useState } from 'react'
import type { Worker } from 'tesseract.js'
import workerUrl from 'tesseract.js/dist/worker.min.js?url'
import { dollars, parseReceiptText, reviewReceipt } from './receipts'
import type { ParsedReceipt, ReceiptForm } from './receipts'

type Props={members:{id:number;display_name:string}[];value:ReceiptForm;onChange:(form:ReceiptForm)=>void;onParsed:(receipt:ParsedReceipt)=>void;disabled:boolean;onScanning:(value:boolean)=>void}

export default function ReceiptEditor({members,value,onChange,onParsed,disabled,onScanning}:Props){
 const [file,setFile]=useState<File|null>(null),[imageUrl,setImageUrl]=useState(''),[text,setText]=useState('')
 const [scanning,setScanning]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState(''),[warnings,setWarnings]=useState<string[]>([])
 const worker=useRef<Worker|null>(null),generation=useRef(0)
 const review=reviewReceipt(value)
 useEffect(()=>()=>{if(imageUrl)URL.revokeObjectURL(imageUrl)},[imageUrl])
 useEffect(()=>()=>{generation.current++;void worker.current?.terminate();worker.current=null;onScanning(false)},[onScanning])
 const change=(next:ReceiptForm)=>onChange({...next,confirmed:false})
 const readText=(source:string)=>{const parsed=parseReceiptText(source);setWarnings(parsed.warnings);onParsed(parsed)}
 const cancel=()=>{generation.current++;void worker.current?.terminate();worker.current=null;setScanning(false);onScanning(false);setStatus('Scan cancelled. You can enter items manually.')}
 const scan=async()=>{
  if(!file)return
  const id=++generation.current
  setScanning(true);onScanning(true);setError('');setStatus('Preparing receipt scanner…')
  let active:Worker|null=null
  try{
   // Validate image dimensions before starting the OCR worker.
   const bitmap=await createImageBitmap(file)
   const pixels=bitmap.width*bitmap.height;bitmap.close()
   if(pixels>24000000)throw new Error('Use an image smaller than 24 megapixels.')
   const {createWorker}=await import('tesseract.js')
   active=await createWorker('eng',1,{workerPath:workerUrl,errorHandler:()=>{},logger:message=>{
    if(id===generation.current)setStatus(message.status==='recognizing text'?`Reading receipt… ${Math.round(message.progress*100)}%`:'Preparing receipt scanner…')
   }})
   if(id!==generation.current)return
   worker.current=active
   const result=await active.recognize(file,{rotateAuto:true})
   if(id!==generation.current)return
   setText(result.data.text);readText(result.data.text);setStatus('Scan complete. Review every item and the receipt total before saving.')
  }catch(e){if(id===generation.current){setError(e instanceof Error?e.message:'Could not read this receipt. Try a clearer image or enter the items manually.');setStatus('')}}
  finally{if(active)await active.terminate();if(id===generation.current){worker.current=null;setScanning(false);onScanning(false)}}
 }
 return <div className="receipt-editor">
  <h3>Receipt items</h3>
  <p className="muted">Upload a clear JPG, PNG or WebP receipt (up to 10 MB), or enter items manually. Scanning happens on your device. The scanner downloads reading tools on first use, but your receipt image is never uploaded.</p>
  <div className="receipt-upload">
   <label>Receipt photo<input type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled||scanning} onChange={event=>{
    const next=event.target.files?.[0];setError('')
    if(!next){setFile(null);setImageUrl('');return}
    if(!['image/jpeg','image/png','image/webp'].includes(next.type)||next.size>10*1024*1024){setError('Choose a JPG, PNG or WebP image up to 10 MB.');event.target.value='';setFile(null);setImageUrl('');return}
    setFile(next);setImageUrl(URL.createObjectURL(next))
   }}/></label>
   <button type="button" className="subtle" disabled={!file||disabled||scanning} onClick={()=>void scan()}>{value.items.length?'Scan and replace items':'Scan receipt'}</button>
   {scanning&&<button type="button" className="subtle" onClick={cancel}>Cancel scan</button>}
  </div>
  {scanning&&<progress aria-label="Reading receipt"/>}{status&&<p role="status">{status}</p>}{error&&<p role="alert" className="error">{error}</p>}
  {imageUrl&&<details className="receipt-photo"><summary>View receipt photo</summary><img src={imageUrl} alt="Selected receipt for review"/></details>}
  <details className="receipt-text"><summary>Paste or correct receipt text</summary><label>Receipt text<textarea maxLength={30000} disabled={disabled||scanning} value={text} onChange={event=>setText(event.target.value)} placeholder={'STORE NAME\nMilk 4.00\nBread 3.00\nTax 0.50\nTOTAL 7.50'}/></label><button type="button" className="subtle" disabled={disabled||scanning||!text.trim()} onClick={()=>readText(text)}>Extract items from text</button></details>
  {warnings.length>0&&<div className="receipt-warning" role="status">{warnings.map((warning,i)=><p key={i}>{warning}</p>)}</div>}
  <p className="muted">Enter the full line price for each item, including all quantities. Select everyone sharing that item. Shared items split equally.</p>
  {value.items.map((item,i)=><div className="receipt-item" key={i}>
   <div className="receipt-item-fields"><label>Item {i+1}<input required maxLength={120} value={item.name} disabled={disabled||scanning} onChange={event=>change({...value,items:value.items.map((row,j)=>j===i?{...row,name:event.target.value}:row)})}/></label><label>Line total ($)<input aria-label={`Item ${i+1} line total ($)`} required inputMode="decimal" value={item.amount} disabled={disabled||scanning} onChange={event=>change({...value,items:value.items.map((row,j)=>j===i?{...row,amount:event.target.value}:row)})}/></label><button type="button" className="danger" aria-label={`Remove item ${i+1}`} disabled={disabled||scanning} onClick={()=>change({...value,items:value.items.filter((_,j)=>j!==i)})}>Remove</button></div>
   <fieldset><legend>Who had item {i+1}?</legend>{members.map(member=><label className="checklabel" key={member.id}><input type="checkbox" disabled={disabled||scanning} checked={item.participant_ids.includes(member.id)} onChange={event=>change({...value,items:value.items.map((row,j)=>j===i?{...row,participant_ids:event.target.checked?[...row.participant_ids,member.id]:row.participant_ids.filter(uid=>uid!==member.id)}:row)})}/>{member.display_name}</label>)}</fieldset>
  </div>)}
  <button type="button" className="subtle" disabled={disabled||scanning||value.items.length>=100} onClick={()=>change({...value,items:[...value.items,{name:'',amount:'',participant_ids:[]}]})}>Add item manually</button>
  <div className="receipt-adjustments">{(['tax','tip','discount'] as const).map(key=><label key={key}>{key==='tax'?'Tax ($)':key==='tip'?'Tip / service charge ($)':'Discount ($)'}<input required inputMode="decimal" value={value[key]} disabled={disabled||scanning} onChange={event=>change({...value,[key]:event.target.value})}/></label>)}</div>
  <p className="muted">Tax, tips and receipt-wide discounts are shared in proportion to each roommate’s item costs. For an item-specific discount, reduce that item’s line total instead.</p>
  <p className="receipt-total">Items: ${dollars(review.subtotal)} · Calculated receipt total: ${dollars(review.total)}</p>
  {value.items.length>0&&review.errors.length>0&&<ul className="receipt-validation" role="status">{review.errors.map((error,i)=><li key={i}>{error}</li>)}</ul>}
  <label className="checklabel receipt-confirm"><input type="checkbox" disabled={disabled||scanning} checked={value.confirmed} onChange={event=>onChange({...value,confirmed:event.target.checked})}/>I checked the item prices, assignments and receipt total.</label>
 </div>
}
