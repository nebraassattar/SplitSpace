export type ReceiptItem = {name:string; amount_cents:number; participant_ids:number[]}
export type ReceiptDetails = {items:ReceiptItem[]; tax_cents:number; tip_cents:number; discount_cents:number}
export type ReceiptForm = {items:{name:string; amount:string; participant_ids:number[]}[]; tax:string; tip:string; discount:string; confirmed:boolean}
export type ParsedReceipt = {merchant:string; date:string|null; items:{name:string;amount_cents:number}[]; tax_cents:number;tip_cents:number;discount_cents:number;total_cents:number|null;warnings:string[]}

export const blankReceipt = ():ReceiptForm => ({items:[],tax:'0.00',tip:'0.00',discount:'0.00',confirmed:false})
export const dollars = (value:number) => (value/100).toFixed(2)

export function parseMoney(value:string):number|null {
 if(!/^\d+(\.\d{1,2})?$/.test(value))return null
 const [whole,fraction='']=value.split('.')
 const result=Number(whole)*100+Number(fraction.padEnd(2,'0'))
 return Number.isSafeInteger(result)&&result>=0&&result<=10000000?result:null
}

function receiptDate(text:string):string|null {
 const iso=text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/)
 const us=text.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/)
 const parts=iso?[Number(iso[1]),Number(iso[2]),Number(iso[3])]:us?[Number(us[3].length===2?'20'+us[3]:us[3]),Number(us[1]),Number(us[2])]:null
 if(!parts)return null
 const [year,month,day]=parts, date=new Date(Date.UTC(year,month-1,day))
 return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day?`${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`:null
}

export function parseReceiptText(text:string):ParsedReceipt {
 const lines=text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean)
 const result:ParsedReceipt={merchant:'',date:receiptDate(text),items:[],tax_cents:0,tip_cents:0,discount_cents:0,total_cents:null,warnings:[]}
 let finished=false
 for(const line of lines){
  const match=line.match(/(-?\s*\$?\s*-?\d[\d,]*[.,]\d{2}-?)\s*[A-Za-z*]{0,3}\s*$/)
  if(!match){
   if(!result.merchant&&/[a-z]{3}/i.test(line)&&!/^\d|receipt|invoice|welcome|thank|date|time|tel|phone/i.test(line))result.merchant=line.slice(0,120)
   continue
  }
  const token=match[1].replace(/[\s$]/g,''), negative=token.includes('-')
  const unsigned=token.replace(/-/g,'')
  const normalized=unsigned.includes('.')?unsigned.replace(/,/g,''):unsigned.replace(/,(\d{2})$/,'.$1').replace(/,/g,'')
  const amount=parseMoney(normalized)
  if(amount===null){result.warnings.push(`Check this amount: ${line}`);continue}
  const name=line.slice(0,match.index).replace(/[.\s]+$/,'').trim()
  // Classify summary lines before creating purchasable items. Match complete
  // total labels so a product such as "Total cereal" remains a real item.
  const label=name.toLowerCase().replace(/[^a-z0-9%]+/g,' ').trim().replace(/\s+/g,' ')
  if(!name||/^(?:sub ?total|item[s]? (?:sub ?total|total)|merchandise (?:sub ?total|total)|taxable (?:amount|total)|net amount|total (?:before tax|excl(?:uding)? tax|without tax)|(?:total )?(?:number of )?items(?: purchased)?|item count|(?:sum|total) (?:of|for) (?:all )?(?:items|purchases|groceries))\b/.test(label))continue
  if(/^(cash|change|visa|mastercard|amex|credit|debit|payment|tender|amount paid|balance paid|total paid|card|auth|approved|loyalty|points|you saved|total savings|total discounts?|suggested|recommended)\b/.test(label))continue
  if(/^(?:(?:total|sales) )?(?:tax|vat|gst|hst|pst)\b/.test(label)){result.tax_cents+=amount;continue}
  if(/^(tip|gratuity|service\s+(charge|fee))\b/i.test(name)){result.tip_cents+=amount;continue}
  if(/^(?:(?:grand|net|final|receipt|bill) ?total|total(?: amount| due| sum)?|(?:amount|balance) due|sum(?: total)?)(?: (?:usd|incl(?:uding)? tax|with tax|tax included))?$/.test(label)){result.total_cents=amount;finished=true;continue}
  if(negative||/\b(discount|coupon|savings)\b/i.test(name)){result.discount_cents+=amount;continue}
  if(finished)continue
  if(/^\d+(?:[.,]\d+)?\s*@|^@/i.test(name)){result.warnings.push('Check quantity and unit-price lines against the item totals.');continue}
  if(!/[a-z]/i.test(name)){result.warnings.push(`Check unrecognized line: ${line}`);continue}
  if(amount>0)result.items.push({name:name.slice(0,120),amount_cents:amount})
 }
 const sum=result.items.reduce((n,item)=>n+item.amount_cents,0)+result.tax_cents+result.tip_cents-result.discount_cents
 if(!result.items.length)result.warnings.push('No items detected. Add items manually or correct the receipt text and try again.')
 if(result.total_cents===null)result.warnings.push('No receipt total detected. Enter the total from the receipt before saving.')
 else if(result.total_cents!==sum)result.warnings.push('The extracted items and adjustments do not match the receipt total. Check missing items, tax, tips and discounts.')
 return result
}

export function allocateCents(amount:number,weights:Record<number,number>):Record<number,number>{
 const total=Object.values(weights).reduce((sum,n)=>sum+n,0)
 if(!total)return {}
 const ids=Object.keys(weights).map(Number),shares:Record<number,number>={}
 for(const id of ids)shares[id]=Math.floor(amount*weights[id]/total)
 const remainder=amount-Object.values(shares).reduce((sum,n)=>sum+n,0)
 ids.sort((a,b)=>(amount*weights[b]%total)-(amount*weights[a]%total)||a-b)
 for(const id of ids.slice(0,remainder))shares[id]++
 return shares
}

export function reviewReceipt(form:ReceiptForm){
 const errors:string[]=[],items:ReceiptItem[]=[],base:Record<number,number>={}
 if(!form.items.length||form.items.length>100)errors.push('Include between 1 and 100 items.')
 for(const [i,item] of form.items.entries()){
  const amount=parseMoney(item.amount)
  if(!item.name.trim()||item.name.trim().length>120)errors.push(`Item ${i+1} needs a name.`)
  if(amount===null||amount===0)errors.push(`Item ${i+1} needs a positive line total.`)
  if(!item.participant_ids.length)errors.push(`Assign item ${i+1} to at least one roommate.`)
  if(amount!==null&&amount>0){
   items.push({name:item.name.trim(),amount_cents:amount,participant_ids:item.participant_ids})
   if(item.participant_ids.length){
    const itemShares=allocateCents(amount,Object.fromEntries(item.participant_ids.map(id=>[id,1])))
    for(const [id,share] of Object.entries(itemShares))base[Number(id)]=(base[Number(id)]||0)+share
   }
  }
 }
 const tax=parseMoney(form.tax),tip=parseMoney(form.tip),discount=parseMoney(form.discount)
 if(tax===null||tip===null||discount===null)errors.push('Tax, tip and discount must be valid nonnegative amounts.')
 const subtotal=items.reduce((sum,item)=>sum+item.amount_cents,0)
 if((discount??0)>subtotal)errors.push('Discount cannot exceed the item subtotal.')
 const total=subtotal+(tax??0)+(tip??0)-(discount??0)
 if(total<=0||total>10000000||subtotal>10000000)errors.push('The receipt total must be positive and at most $100,000.')
 const shares={...base}
 if(!errors.length)for(const [value,sign] of [[tax!,1],[tip!,1],[discount!,-1]])for(const [uid,share] of Object.entries(allocateCents(value,base)))shares[Number(uid)]+=sign*share
 return {errors,total,subtotal,shares,details:{items,tax_cents:tax??0,tip_cents:tip??0,discount_cents:discount??0} satisfies ReceiptDetails}
}

export function receiptToForm(receipt:ReceiptDetails):ReceiptForm {
 return {items:receipt.items.map(item=>({name:item.name,amount:dollars(item.amount_cents),participant_ids:[...item.participant_ids]})),tax:dollars(receipt.tax_cents),tip:dollars(receipt.tip_cents),discount:dollars(receipt.discount_cents),confirmed:false}
}
