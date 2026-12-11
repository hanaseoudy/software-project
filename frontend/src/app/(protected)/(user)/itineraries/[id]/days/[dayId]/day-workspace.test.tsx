import {act,fireEvent,render,screen,waitFor,within} from "@testing-library/react";
import {ToastProvider} from "@/components/feedback";
import {apiFetch,ApiError} from "@/lib/api";
import {DayWorkspace} from "./day-workspace";
import type {DayData} from "./day-data";

const id="aaaaaaaaaaaaaaaaaaaaaaaa", dayId="bbbbbbbbbbbbbbbbbbbbbbbb", aid="cccccccccccccccccccccccc", bid="dddddddddddddddddddddddd";
const fixture=(): DayData => ({
 itineraryId:id,title:"Egypt trip",day:{id:dayId,dayNumber:2,date:"2028-02-29",cityId:"CAI",notes:"Museum day"},
 activities:{items:[{id:aid,dayId,name:"Museum",description:"History visit",time:"09:00",cost:5,currency:"USD",images:["/api/uploads/activity/test.png"]}],page:1,pageSize:10,total:1,totalPages:1},
 budgets:[{id:bid,dayId,category:"FOOD",description:"Lunch",amount:10,currency:"EUR"}], totals:[{currency:"EUR",total:10},{currency:"USD",total:5}]
});

jest.mock("@/lib/api",()=>({...jest.requireActual("@/lib/api"),apiFetch:jest.fn()}));
jest.mock("@/components/reference-data/reference-data-api",()=>({
 clearReferenceDataCache:jest.fn(),getCities:async()=>[{id:"c",cityId:"CAI",name:"Cairo",countryCode:"EG"},{id:"g",cityId:"GIZ",name:"Giza",countryCode:"EG"}]
}));
const fetch=jest.mocked(apiFetch);
let data:DayData,mutation:(url:string,init:{json?:unknown;body?:unknown})=>Promise<unknown>;
function serve(){fetch.mockImplementation(async(url,init)=>{
 if(init?.method)return await mutation(url,init) as never;
 if(url.endsWith("/budget-summary"))return {itineraryId:id,days:[{dayId,totals:data.totals}]} as never;
 if(url.includes("/activities?"))return data.activities as never;
 if(url.endsWith("/budgets"))return data.budgets as never;
 if(url.startsWith("/activities/"))return data.activities.items.find(item=>url.endsWith(item.id)) as never;
 return {id,title:data.title,days:[data.day]} as never;
});}
beforeEach(()=>{jest.clearAllMocks();data=fixture();mutation=async()=>({});serve();});
const show=()=>render(<ToastProvider><DayWorkspace initial={data}/></ToastProvider>);
const calls=()=>fetch.mock.calls.filter(([,init])=>init?.method);
const form=(name:string)=>screen.getByRole("form",{name});
const click=(name:string)=>fireEvent.click(screen.getByRole("button",{name}));
const fill=(node:HTMLElement,label:string,value:string)=>fireEvent.change(within(node).getByLabelText(label,{exact:false}),{target:{value}});
const confirm=async(name:string)=>fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button",{name}));
const finish=async()=>waitFor(()=>expect(screen.getByRole("button",{name:"Refresh day"})).toBeEnabled());
test("owner day renders number/date, city/notes, activity details/images, budgets and native totals",async()=>{
 show();await screen.findByRole("option",{name:"Cairo"});
 expect(screen.getByRole("heading",{name:"Day 2"})).toBeVisible();
 expect(screen.getByText("Tue 29 Feb 2028")).toHaveAttribute("dateTime","2028-02-29");
 expect(screen.getByRole("combobox",{name:/City/})).toHaveValue("CAI");
 expect(screen.getByRole("textbox",{name:"Notes"})).toHaveValue("Museum day");
 expect(screen.getByText("History visit")).toBeVisible();
 expect(screen.getByRole("img",{name:"Museum, image 1"})).toHaveAttribute("src","/api/uploads/activity/test.png");
 expect(within(screen.getByRole("region",{name:"Day budget totals"})).getByText("USD 5.00")).toBeVisible();
 expect(screen.queryByRole("option",{name:"INTERCITY TRANSPORT"})).not.toBeInTheDocument();
});
test("city/notes PATCH refetches server numbering/date",async()=>{
 show();await screen.findByRole("option",{name:"Giza"});
 fill(form("Edit day"),"City","GIZ");fill(form("Edit day"),"Notes","Updated");
 mutation=async()=>{data.day={...data.day,cityId:"GIZ",notes:"Updated",dayNumber:4,date:"2029-01-01"};return {};};
 fireEvent.submit(form("Edit day"));await screen.findByRole("heading",{name:"Day 4"});
 expect(calls()[0]).toEqual([`/itineraries/${id}/days/${dayId}`,{method:"PATCH",json:{cityId:"GIZ",notes:"Updated"}}]);
 expect(screen.getByText("Mon 1 Jan 2029")).toBeVisible();
});
test("missing city/excess notes prevented",async()=>{
 show();await screen.findByRole("option",{name:"Cairo"});fill(form("Edit day"),"City","");fill(form("Edit day"),"Notes","n".repeat(1001));
 fireEvent.submit(form("Edit day"));expect(await screen.findByText("Choose a city.")).toBeVisible();expect(screen.getByText(/at most 1000/)).toBeVisible();expect(calls()).toHaveLength(0);
});
test("activity create supports time and zero cost",async()=>{
 show();const node=form("Add activity");fill(node,"Name","Walk");fill(node,"Description","River");fill(node,"Time","10:30");fill(node,"Cost","0");
 fireEvent.submit(node);await finish();
 expect(calls()[0]).toEqual([`/itineraries/${id}/days/${dayId}/activities`,{method:"POST",json:{name:"Walk",description:"River",time:"10:30",cost:0,currency:"USD"}}]);
});
test("activity name/description/time/cost validation",async()=>{
 show();const node=form("Add activity");fill(node,"Time","25:00");fill(node,"Cost","-1");fireEvent.submit(node);
 expect(await screen.findByText("Enter an activity name.")).toBeVisible();expect(screen.getByText("Enter an activity description.")).toBeVisible();expect(screen.getByText("Use 24-hour HH:mm time.")).toBeVisible();expect(calls()).toHaveLength(0);
});
test("activity edit loads detail, clears optional fields and preserves images",async()=>{
 show();click("Edit activity");const node=await screen.findByRole("form",{name:"Save activity"});
 expect(fetch).toHaveBeenCalledWith(`/activities/${aid}`);fill(node,"Time","");fill(node,"Cost","");fireEvent.submit(node);await finish();
 expect(calls()[0]).toEqual([`/activities/${aid}`,{method:"PATCH",json:{name:"Museum",description:"History visit",time:null,cost:null}}]);
 expect(screen.getByRole("img",{name:"Museum, image 1"})).toBeVisible();
});
test("activity delete cancellation and confirmation",async()=>{
 show();click("Delete activity");click("Go back");expect(calls()).toHaveLength(0);
 mutation=async()=>{data.activities={...data.activities,items:[],total:0,totalPages:0};return {};};
 click("Delete activity");await confirm("Delete activity");await screen.findByText("Make time for something memorable");
 expect(calls()[0]).toEqual([`/activities/${aid}`,{method:"DELETE"}]);
});
test("PNG uses multipart image field and no manual boundary",async()=>{
 const view=show(),file=new File(["png"],"a.png",{type:"image/png"});
 fireEvent.change(view.container.querySelector('input[type="file"]')!,{target:{files:[file]}});
 await waitFor(()=>expect(calls()).toHaveLength(1));await finish();
 expect(calls()[0][0]).toBe(`/activities/${aid}/images`);expect((calls()[0][1]?.body as FormData).get("image")).toBe(file);expect(calls()[0][1]?.headers).toBeUndefined();
});
test.each([["bad.gif","image/gif",1],["large.png","image/png",5242881]] as const)("invalid upload %s",async(name,type,size)=>{
 const view=show(),file=new File(["a"],name,{type});Object.defineProperty(file,"size",{value:size});
 fireEvent.change(view.container.querySelector('input[type="file"]')!,{target:{files:[file]}});
 await waitFor(()=>expect(screen.getAllByRole("alert").length).toBeGreaterThan(0));expect(calls()).toHaveLength(0);
});
test("five-image limit blocks upload",async()=>{
 data.activities.items[0].images=Array.from({length:5},(_,i)=>`/api/uploads/activity/${i}.png`);const view=show();
 expect(screen.getByRole("button",{name:"Add images"})).toBeDisabled();
 fireEvent.change(view.container.querySelector('input[type="file"]')!,{target:{files:[new File(["a"],"a.png",{type:"image/png"})]}});
 await screen.findByText(/Limit reached/);expect(calls()).toHaveLength(0);
});
test("image removal is confirmed and uses stored URL",async()=>{
 show();click("Remove image 1 from Museum");click("Go back");expect(calls()).toHaveLength(0);
 mutation=async()=>{data.activities.items[0].images=[];return {};};
 click("Remove image 1 from Museum");await confirm("Remove image");await finish();
 expect(calls()[0]).toEqual([`/activities/${aid}/images?url=%2Fapi%2Fuploads%2Factivity%2Ftest.png`,{method:"DELETE"}]);
 expect(screen.queryByRole("img")).not.toBeInTheDocument();
});
test("budget create preserves category/description/zero/currency",async()=>{
 show();const node=form("Add budget entry");fill(node,"Description","Taxi");fill(node,"Amount","0");fill(node,"Category","IN_CITY_TRANSPORT");fireEvent.submit(node);await finish();
 expect(calls()[0]).toEqual([`/itineraries/${id}/days/${dayId}/budgets`,{method:"POST",json:{category:"IN_CITY_TRANSPORT",description:"Taxi",amount:0,currency:"USD"}}]);
});
test("budget edit cancellation/save and authoritative totals",async()=>{
 show();click("Edit budget entry");click("Cancel editing");expect(calls()).toHaveLength(0);click("Edit budget entry");fill(form("Save budget entry"),"Amount","20");
 mutation=async()=>{data.budgets[0].amount=20;data.totals[0].total=75;return {};};
 fireEvent.submit(form("Save budget entry"));await finish();
 expect(calls()[0]).toEqual([`/budgets/${bid}`,{method:"PATCH",json:{category:"FOOD",description:"Lunch",amount:20,currency:"EUR"}}]);
 expect(within(screen.getByRole("region",{name:"Day budget totals"})).getByText("EUR 75.00")).toBeVisible();
});
test("budget delete cancellation and confirmation",async()=>{
 show();click("Delete budget entry");click("Go back");expect(calls()).toHaveLength(0);
 mutation=async()=>{data.budgets=[];return {};};click("Delete budget entry");await confirm("Delete budget entry");await screen.findByText("Start planning your daily expenses");
 expect(calls()[0]).toEqual([`/budgets/${bid}`,{method:"DELETE"}]);
});
test("negative budget amount stays field-level",async()=>{
 show();fill(form("Add budget entry"),"Amount","-2");fireEvent.submit(form("Add budget entry"));expect(await screen.findByText(/non-negative amount/)).toBeVisible();expect(calls()).toHaveLength(0);
});
test("backend city field errors retained",async()=>{
 mutation=async()=>{throw new ApiError(400,"Validation failed",{cityId:["Unsupported city"]});};
 show();await screen.findByRole("option",{name:"Cairo"});fireEvent.submit(form("Edit day"));await screen.findByText("Unsupported city");expect(screen.getByRole("combobox",{name:/City/})).toHaveAttribute("aria-invalid","true");
});
test("server activity pagination links",()=>{
 data.activities={...data.activities,page:2,total:25,totalPages:3};show();
 expect(within(screen.getByRole("navigation",{name:"Activity pages"})).getByRole("link",{name:"Next page"})).toHaveAttribute("href",`/itineraries/${id}/days/${dayId}?page=3`);
});
test("deleting the last activity on the last page moves to the new last page",async()=>{
 const earlier=Array.from({length:10},(_,i)=>({...fixture().activities.items[0],id:`e${String(i).padStart(23,"0")}`,name:`Earlier ${i+1}`}));
 data.activities={...data.activities,page:2,total:11,totalPages:2};
 window.history.replaceState(null,"",`/itineraries/${id}/days/${dayId}?page=2`);
 mutation=async()=>{fetch.mockImplementation(async(url,init)=>{
  if(url.includes("/activities?page=2"))return {items:[],page:2,pageSize:10,total:10,totalPages:1} as never;
  if(url.includes("/activities?page=1"))return {items:earlier,page:1,pageSize:10,total:10,totalPages:1} as never;
  if(url.endsWith("/budget-summary"))return {itineraryId:id,days:[{dayId,totals:data.totals}]} as never;
  if(url.endsWith("/budgets"))return data.budgets as never;
  return init?.method?{}:{id,title:data.title,days:[data.day]} as never;
 });return {};};
 show();click("Delete activity");await confirm("Delete activity");
 expect(await screen.findByText("Earlier 1")).toBeVisible();
 expect(screen.queryByText("No activities on this page")).not.toBeInTheDocument();
 expect(window.location.pathname+window.location.search).toBe(`/itineraries/${id}/days/${dayId}`);
 expect(calls()).toHaveLength(1);
});
test("pending request prevents competing writes",async()=>{
 let done!:()=>void;mutation=()=>new Promise(resolve=>{done=()=>resolve({});});
 show();await screen.findByRole("option",{name:"Cairo"});fireEvent.submit(form("Edit day"));fireEvent.submit(form("Edit day"));expect(calls()).toHaveLength(1);expect(screen.getByRole("button",{name:"Add activity"})).toBeDisabled();
 await act(async()=>done());await finish();
});
test.each([0,401,403,404,409,503])("mutation failure %s is not replayed",async status=>{
 mutation=async()=>{throw new ApiError(status,"Request failed");};show();click("Delete activity");await confirm("Delete activity");
 await waitFor(()=>expect(screen.getAllByText("Request failed").length).toBeGreaterThan(0));expect(calls()).toHaveLength(1);expect(fetch.mock.calls.filter(([,init])=>!init?.method)).toHaveLength(4);
});
test("refresh failure blocks stale writes until retry",async()=>{
 mutation=async()=>{fetch.mockRejectedValue(new ApiError(503,"Unavailable"));return {};};
 show();click("Delete budget entry");await confirm("Delete budget entry");await screen.findByText("Refresh this day before continuing");expect(screen.queryByRole("button",{name:"Save day"})).not.toBeInTheDocument();
 serve();click("Try again");await screen.findByRole("heading",{name:"Day 2"});
});
test("ITN-05: links back to the itinerary overview instead of a placeholder",async()=>{
 show();await screen.findByRole("option",{name:"Cairo"});
 expect(screen.getByRole("link",{name:"Back to itinerary overview"})).toHaveAttribute("href",`/itineraries/${id}`);
 expect(screen.queryByText(/not available yet/)).not.toBeInTheDocument();
});
