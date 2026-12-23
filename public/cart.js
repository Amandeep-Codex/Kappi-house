const menu = groups.flatMap(group => group.slice(2))
const extras = [
  ['Milk','Sugar','Cardamom'],
  ['Milk','Sugar','Cinnamon'],
  ['Milk','Sugar','Ice'],
  ['Almonds','Honey','Chocolate sauce'],
  ['Coconut','Honey','Cream'],
  ['Butter','Cinnamon','Honey'],
  ['Cheese','Mint chutney','Onion'],
  ['Cheese','Paneer','Peppers'],
  ['Cheese','Green chilli','Coriander']
]
// Mask zero keeps existing plain-item cart keys compatible.
const dishes = menu.flatMap(([name,price],i) =>
  Array.from({length:8},(_,mask)=>{
    const options = extras[i].filter((_,bit)=>mask & (1<<bit)).join(', ')
    return [name+(options?' + '+options:''),price,i,options]
  }))
const selected = menu.map(()=>0)
const menuItems = [...document.querySelectorAll('.item')]
menuItems.forEach((item,i) => {
  const col = i % 3, row = Math.floor(i / 3)
  const photo = document.createElement("span")
  photo.className = "food-photo"
  photo.style.setProperty("--x", (-col * 100 / 3 - 0.17) + "%")
  photo.style.setProperty("--y", (-row * 100 / 3 - 3.4) + "%")
  photo.innerHTML = '<img src="menu.jpg" alt="">'
  item.prepend(photo)
  item.removeAttribute('tabindex')
  const choices=document.createElement('details')
  choices.className='extras'
  choices.innerHTML='<summary>Customize</summary><fieldset><legend>Free extras</legend>'+
    extras[i].map((label,bit)=>'<label><input type="checkbox" value="'+(1<<bit)+'">'+label+'</label>').join('')+
    '</fieldset><p>Choose extras, then add this version. Each combination has its own quantity.</p>'
  item.append(choices)
  choices.onchange=()=>{
    const checked=[...choices.querySelectorAll('input:checked')]
    selected[i]=checked.reduce((mask,input)=>mask | Number(input.value),0)
    choices.querySelector('summary').textContent=checked.length?'Extras: '+checked.map(input=>input.parentElement.textContent).join(', '):'Customize'
    render()
  }
})
const basket = document.querySelector('#basket')
const panel = document.querySelector('dialog')
const lines = document.querySelector('#lines')
const guestKey = 'kappi-house-cart-v1'
const account = document.body.dataset.cart
const key = account ? guestKey+':'+account : guestKey
addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
let saved = {}
try { saved = JSON.parse(localStorage.getItem(key)) || {} } catch {}
const counts = dishes.map(([name]) => Number.isSafeInteger(saved[name]) && saved[name]>0 ? saved[name] : 0)

try {
  if (account && localStorage.getItem(guestKey)) {
    const guest = JSON.parse(localStorage.getItem(guestKey)) || {}
    dishes.forEach(([name],i)=>{
      if(Number.isSafeInteger(guest[name]) && guest[name]>0) counts[i]+=guest[name]
    })
    localStorage.setItem(key, JSON.stringify(Object.fromEntries(dishes.map(([name],i)=>[name,counts[i]]))))
    localStorage.removeItem(guestKey)
  }
} catch {}
function controls(i) {
  const name = dishes[i][0]
  return '<div class="quantity" data-index="'+i+'">'+(counts[i] ?
    `<button data-change="-1" aria-label="Remove one ${name}">−</button><span>${counts[i]}</span><button data-change="1" aria-label="Add one ${name}">+</button>` :
    `<button class="add" data-change="1" aria-label="Add ${name} to cart">+ Add</button>`)+'</div>'
}
const pay = document.querySelector('#pay')
const confirmation = document.querySelector('#confirmation')
function render(processed = false){
  let total = 0, count = 0
  menuItems.forEach((item,index)=>{
    item.querySelector('.quantity')?.remove()
    item.insertAdjacentHTML('beforeend',controls(index*8+selected[index]))
  })
  lines.innerHTML = dishes.map(([name,price,index,options],i)=>{
    const qty = counts[i]
    if (!qty) return ''
    total += qty*price
    count += qty
    return `<div class="line" data-index="${i}"><h4>${menu[index][0]}<b>₹${qty*price}</b></h4>${options ? '<div class="chosen"><strong>Additions</strong> '+options+'</div>' : ''}<div class="row">${controls(i)}<button class="remove" data-change="clear" aria-label="Remove all ${name}">Remove</button></div></div>`
  }).join('') || '<p>Your cart is empty.</p>'
  basket.querySelector('strong').textContent = 'Cart ('+count+')'
  basket.querySelector('span').textContent = '₹'+total
  document.querySelector('#checkout').hidden = !count
  pay.disabled = !count
  pay.textContent = 'Pay ₹'+total
  lines.hidden = processed
  document.querySelector('#total').hidden = processed
  confirmation.textContent = processed ? 'Order has been processed.' : ''
  document.querySelector('#total strong').textContent = '₹'+total
}
document.addEventListener('click', event=>{
  const button = event.target.closest('[data-change]')
  if (!button) return
  const i = Number(button.closest('[data-index]').dataset.index)
  const change = button.dataset.change
  counts[i] = change==='clear' ? 0 : Math.max(0, counts[i]+Number(change))
  try {localStorage.setItem(key, JSON.stringify(Object.fromEntries(dishes.map(([name],j)=>[name,counts[j]]))))} catch {}
  render()
  const scope = panel.open ? lines : menuItems[dishes[i][2]]
  const row = scope.querySelector('[data-index="'+i+'"]')
  const next = row?.querySelector('[data-change="'+change+'"]') || row?.querySelector('button') || document.querySelector('#close')
  next.focus({preventScroll:true})
})
pay.onclick = () => {
  if (!counts.some(qty => qty > 0)) return
  counts.fill(0)
  selected.fill(0)
  document.querySelectorAll('.extras').forEach(details=>{
    details.open=false
    details.querySelector('summary').textContent='Customize'
    details.querySelectorAll('input').forEach(input=>input.checked=false)
  })
  try { localStorage.removeItem(key) } catch {}
  render(true)
  document.querySelector('#continue').focus()
}
basket.onclick = () => { render(); panel.showModal() }
document.querySelector('#close').onclick = () => panel.close()
document.querySelector('#continue').onclick = () => { panel.close(); location.hash='menu'; document.querySelector('#menu').scrollIntoView() }
render()

async function showUsername(){
  if (!account || document.querySelector('.account span').textContent !== 'My account') return
  const response = await fetch('/account',{cache:'no-store'})
  if (!response.ok) return
  const page = new DOMParser().parseFromString(await response.text(),'text/html')
  const username = page.querySelector('h1')?.textContent.match(/^Welcome, ([\w.-]+)$/)?.[1]
  if(username){
    const label=document.querySelector('.account span')
    label.textContent=username
    label.title=username
  }
}
showUsername().catch(()=>{})
