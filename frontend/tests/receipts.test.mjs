import test from 'node:test'
import assert from 'node:assert/strict'
import {parseReceiptText,parseMoney,reviewReceipt,receiptToForm} from '../src/receipts.ts'

test('extract items and adjustments without counting totals or payment lines as purchases',()=>{
 const result=parseReceiptText('CORNER MARKET\n12/01/2026\nMilk 4.00 F\nBread $3.00\nSubtotal 7.00\nTax 0.70\nTip 1.00\nCoupon -0.50\nTOTAL $8.20\nCASH 10.00\nCHANGE 1.80\nYou saved 0.50')
 assert.equal(result.merchant,'CORNER MARKET')
 assert.equal(result.date,'2026-12-01')
 assert.deepEqual(result.items,[{name:'Milk',amount_cents:400},{name:'Bread',amount_cents:300}])
 assert.equal(result.tax_cents,70);assert.equal(result.tip_cents,100);assert.equal(result.discount_cents,50)
 assert.equal(result.total_cents,820);assert.deepEqual(result.warnings,[])
})

test('unbalanced or incomplete OCR requires manual review',()=>{
 const result=parseReceiptText('CAFE\nCoffee 2.00\nTOTAL 5.00')
 assert.match(result.warnings.join(' '),/do not match/)
 assert.equal(parseReceiptText('CAFE\nCoffee 2.00').total_cents,null)
 assert.match(parseReceiptText('Unreadable').warnings.join(' '),/No items detected/)
})

test('net total labels are receipt totals and never assignable items',()=>{
 for(const label of ['Net total','NET TOTAL:','Net-Total','NETTOTAL','Net   Total']){
  const result=parseReceiptText(`MARKET\nMilk 4.00\nBread 3.00\n${label} 7.00`)
  assert.deepEqual(result.items,[{name:'Milk',amount_cents:400},{name:'Bread',amount_cents:300}],label)
  assert.equal(result.total_cents,700,label)
  assert.deepEqual(result.warnings,[],label)
 }
})

test('a later final total overrides the net total while tax still counts',()=>{
 const result=parseReceiptText('MARKET\nNet weight apples 5.00\nBread 2.00\nNet total 7.00\nTax 0.70\nGrand total 7.70')
 assert.deepEqual(result.items,[{name:'Net weight apples',amount_cents:500},{name:'Bread',amount_cents:200}])
 assert.equal(result.tax_cents,70)
 assert.equal(result.total_cents,770)
 assert.deepEqual(result.warnings,[])
})

test('only grocery items are assignable, not item counts, sums or payment summaries',()=>{
 const result=parseReceiptText('MARKET\nTotal cereal 4.00\nSumac spice 3.00\nSub-total 7.00\nItems total 7.00\nSum of all items 7.00\nTaxable total 7.00\nTotal before tax 7.00\nTotal items 2.00\nTax 0.70\nNet total 7.70\nFinal total 7.70\nTotal paid 7.70')
 assert.deepEqual(result.items,[{name:'Total cereal',amount_cents:400},{name:'Sumac spice',amount_cents:300}])
 assert.equal(result.tax_cents,70)
 assert.equal(result.total_cents,770)
 assert.deepEqual(result.warnings,[])
})

test('a sum label can supply the receipt total without becoming an item',()=>{
 for(const label of ['SUM','Sum total','Total sum','Total (including tax)']){
  const result=parseReceiptText(`MARKET\nBread 3.00\n${label} 3.00`)
  assert.deepEqual(result.items,[{name:'Bread',amount_cents:300}])
  assert.equal(result.total_cents,300)
  assert.deepEqual(result.warnings,[])
 }
})

test('read decimal commas, thousands, negative prices and trailing discount signs',()=>{
 const result=parseReceiptText('STORE\nItem 2,99\nBig item 1,200.00\nCoupon 1.00-\nTOTAL 1201.99')
 assert.deepEqual(result.items.map(i=>i.amount_cents),[299,120000])
 assert.equal(result.discount_cents,100)
 assert.equal(result.total_cents,120199)
})

test('do not parse unit-price metadata or invalid calendar dates as extra items',()=>{
 const result=parseReceiptText('STORE\n02/30/2026\nApples 6.00\n2 @ 3.00\nTOTAL 6.00')
 assert.equal(result.items.length,1);assert.equal(result.date,null)
 assert.match(result.warnings.join(' '),/quantity/)
})

test('allocate shared items, tax, tip and discounts identically to the server',()=>{
 const form={items:[{name:'Coffee',amount:'10.00',participant_ids:[1]},{name:'Lunch',amount:'20.00',participant_ids:[2]},{name:'Snack',amount:'10.00',participant_ids:[1,2]}],tax:'4.00',tip:'8.00',discount:'2.00',confirmed:true}
 const result=reviewReceipt(form)
 assert.deepEqual(result.errors,[]);assert.equal(result.total,5000)
 assert.deepEqual(result.shares,{1:1875,2:3125})
 assert.deepEqual(receiptToForm(result.details).items,form.items)
 assert.equal(receiptToForm(result.details).confirmed,false)
})

test('reject unassigned items, invalid money and discounts above the subtotal',()=>{
 assert.equal(parseMoney('0.00'),0);assert.equal(parseMoney('1.001'),null);assert.equal(parseMoney('-1.00'),null)
 const result=reviewReceipt({items:[{name:'Item',amount:'1.00',participant_ids:[]}],tax:'0',tip:'0',discount:'2',confirmed:false})
 assert.match(result.errors.join(' '),/Assign item/)
 assert.match(result.errors.join(' '),/Discount/)
 assert.equal(result.subtotal,100,'item prices contribute to the subtotal before assignment')
})
