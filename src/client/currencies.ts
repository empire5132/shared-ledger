// Search suggestions only; inclusion does not imply CBC rate availability.
export const currencyOptions = [
  {code:'USD',name:'美元',aliases:'美金'},
  {code:'JPY',name:'日圓',aliases:'日元 日幣'},
  {code:'EUR',name:'歐元',aliases:'歐幣'},
  {code:'GBP',name:'英鎊',aliases:''},
  {code:'HKD',name:'港幣',aliases:'港元'},
  {code:'MOP',name:'澳門幣',aliases:'澳門元 葡幣'},
  {code:'CNY',name:'人民幣',aliases:'RMB'},
  {code:'KRW',name:'韓元',aliases:'韓幣'},
  {code:'SGD',name:'新加坡幣',aliases:'新幣 新加坡元'},
  {code:'MYR',name:'馬來西亞令吉',aliases:'馬幣 馬來幣'},
  {code:'THB',name:'泰銖',aliases:'泰幣'},
  {code:'VND',name:'越南盾',aliases:'越南幣 越幣'},
  {code:'IDR',name:'印尼盾',aliases:'印尼幣 印尼盧比'},
  {code:'PHP',name:'菲律賓披索',aliases:'菲幣 菲律賓比索'},
  {code:'AUD',name:'澳幣',aliases:'澳元 澳大利亞元'},
  {code:'NZD',name:'紐西蘭幣',aliases:'紐幣 紐元'},
  {code:'CAD',name:'加拿大幣',aliases:'加幣 加元'},
  {code:'CHF',name:'瑞士法郎',aliases:'瑞郎'},
  {code:'SEK',name:'瑞典克朗',aliases:''},
  {code:'NOK',name:'挪威克朗',aliases:''},
  {code:'DKK',name:'丹麥克朗',aliases:''},
  {code:'INR',name:'印度盧比',aliases:'印度幣'},
];
export function searchCurrencies(query: string, existing: string[]) {
  const term = query.trim().toLocaleLowerCase();
  return currencyOptions.filter(c => !existing.includes(c.code) &&
    `${c.code} ${c.name} ${c.aliases}`.toLocaleLowerCase().includes(term));
}
