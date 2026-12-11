import {render,screen} from "@testing-library/react";
import {ApiError} from "@/lib/api";
import {serverFetch} from "@/lib/api/server";
import Page,{dynamic} from "./page";
import Loading from "./loading";
import type {DayData} from "./day-data";

const id="aaaaaaaaaaaaaaaaaaaaaaaa", dayId="bbbbbbbbbbbbbbbbbbbbbbbb", aid="cccccccccccccccccccccccc", bid="dddddddddddddddddddddddd";
const fixture=(): DayData => ({
 itineraryId:id,title:"Egypt trip",day:{id:dayId,dayNumber:2,date:"2028-02-29",cityId:"CAI",notes:"Museum day"},
 activities:{items:[{id:aid,dayId,name:"Museum",description:"History visit",time:"09:00",cost:5,currency:"USD",images:["/api/uploads/activity/test.png"]}],page:1,pageSize:10,total:1,totalPages:1},
 budgets:[{id:bid,dayId,category:"FOOD",description:"Lunch",amount:10,currency:"EUR"}], totals:[{currency:"EUR",total:10},{currency:"USD",total:5}]
});

jest.mock("@/lib/api/server",()=>({serverFetch:jest.fn()}));
jest.mock("@/components/auth",()=>({SessionRecovery:()=> <p>Recovering session</p>}));
jest.mock("./day-workspace",()=>({DayWorkspace:({initial}:{initial:DayData})=><h1>{initial.title}</h1>}));
jest.mock("next/navigation",()=>({notFound:()=>{throw new Error("NOT_FOUND");}}));
const fetch=jest.mocked(serverFetch);
beforeEach(()=>fetch.mockReset());
const page=(params={id,dayId},query:Record<string,string>={})=>Page({params:Promise.resolve(params),searchParams:Promise.resolve(query)});
test("dynamic SSR",()=>expect(dynamic).toBe("force-dynamic"));
test("renders owner day from verified endpoints",async()=>{
 const data=fixture();fetch.mockImplementation(async path=>{
 if(path.endsWith("/budget-summary"))return {itineraryId:id,days:[{dayId,totals:data.totals}]} as never;
 if(path.includes("/activities?"))return data.activities as never;
 if(path.endsWith("/budgets"))return data.budgets as never;
 return {id,title:data.title,days:[data.day]} as never;
 });
 render(await page());expect(screen.getByRole("heading",{name:"Egypt trip"})).toBeVisible();
});
test.each([{id:"bad",dayId},{id,dayId:"bad"},{id:"",dayId}])("invalid route %o",async params=>{
 await expect(page(params)).rejects.toThrow("NOT_FOUND");expect(fetch).not.toHaveBeenCalled();
});
test.each([400,403,404])("inaccessible status %s hides existence",async status=>{
 fetch.mockRejectedValue(new ApiError(status,"Private"));await expect(page()).rejects.toThrow("NOT_FOUND");
});
test("401 renders session recovery",async()=>{
 fetch.mockRejectedValue(new ApiError(401,"Expired"));render(await page());expect(screen.getByText("Recovering session")).toBeVisible();
});
test.each([0,409,500])("error %s allows retry",async status=>{
 fetch.mockRejectedValue(new ApiError(status,"Please retry"));render(await page({id,dayId},{page:"2"}));
 expect(screen.getByRole("alert")).toHaveTextContent("Please retry");
 expect(screen.getByRole("link",{name:"Try again"})).toHaveAttribute("href",`/itineraries/${id}/days/${dayId}?page=2`);
});
test("loading announced",()=>{render(<Loading/>);expect(screen.getByRole("status")).toHaveTextContent("Loading your itinerary day");});

test("SSR error feedback crosses the server/client boundary as a plain message",async()=>{
 fetch.mockRejectedValue(new ApiError(503,"Service temporarily unavailable"));
 const serialized=JSON.stringify(await page());
 expect(serialized).toContain('"message":"Service temporarily unavailable"');
 expect(serialized).not.toContain('"error":');
});
