import { ApiError } from "@/lib/api";
import { entryBody, readDay, validateEntry, validId, type DayData, type EntryValues, type Read } from "./day-data";

const id="aaaaaaaaaaaaaaaaaaaaaaaa", dayId="bbbbbbbbbbbbbbbbbbbbbbbb", aid="cccccccccccccccccccccccc", bid="dddddddddddddddddddddddd";
const fixture=(): DayData => ({
 itineraryId:id,title:"Egypt trip",day:{id:dayId,dayNumber:2,date:"2028-02-29",cityId:"CAI",notes:"Museum day"},
 activities:{items:[{id:aid,dayId,name:"Museum",description:"History visit",time:"09:00",cost:5,currency:"USD",images:["/api/uploads/activity/test.png"]}],page:1,pageSize:10,total:1,totalPages:1},
 budgets:[{id:bid,dayId,category:"FOOD",description:"Lunch",amount:10,currency:"EUR"}], totals:[{currency:"EUR",total:10},{currency:"USD",total:5}]
});

const values: EntryValues={name:"Museum",description:"History",time:"",amount:"0",currency:"USD",category:"FOOD"};
test.each(["activity","budget"] as const)("zero is valid for %s",mode=>expect(validateEntry(mode,values)).toEqual({}));
test.each(["-1","NaN","Infinity","1.234","1e2",""])("invalid budget amount %s",amount=>{
 expect(validateEntry("budget",{...values,amount})).toHaveProperty("amount");
});
test.each(["25:00","12:60","1:30","09:00\n"])("invalid time %s",time=>{
 expect(validateEntry("activity",{...values,time})).toHaveProperty("time");
});
test("activity name and description are required but cost and time optional",()=>{
 expect(validateEntry("activity",{...values,name:" ",description:" "})).toMatchObject({name:expect.any(Array),description:expect.any(Array)});
 expect(validateEntry("activity",{...values,amount:"",currency:""})).toEqual({});
});
test("unsupported category/currency rejected",()=>{
 expect(validateEntry("budget",{...values,category:"INTERCITY_TRANSPORT",currency:"XYZ"})).toMatchObject({category:expect.any(Array),currency:expect.any(Array)});
});
test("optional clearing uses null only for edits; zero is preserved without images",()=>{
 expect(entryBody("activity",{...values,amount:""},false)).toEqual({name:"Museum",description:"History"});
 expect(entryBody("activity",{...values,amount:""},true)).toEqual({name:"Museum",description:"History",time:null,cost:null});
 expect(entryBody("activity",values,true)).toEqual({name:"Museum",description:"History",time:null,cost:0,currency:"USD"});
});
const fetchFor=(data=fixture())=>jest.fn(async(path:string)=>{
 if(path.endsWith("/budget-summary"))return {itineraryId:id,days:[{dayId,totals:data.totals}]};
 if(path.includes("/activities?"))return data.activities;
 if(path.endsWith("/budgets"))return data.budgets;
 return {id,title:data.title,days:[data.day]};
});
test("verified owner read fetches persisted data once and uses authoritative totals",async()=>{
 const data=fixture();data.totals[0].total=999;const fetch=fetchFor(data);
 expect(await readDay(fetch as Read,id,dayId,1)).toEqual(data);
 expect(fetch).toHaveBeenCalledTimes(4);
 expect(fetch).toHaveBeenCalledWith(`/itineraries/${id}/days/${dayId}/activities?page=1`);
});
test("wrong itinerary/day association stops child reads",async()=>{
 const fetch=fetchFor();await expect(readDay(fetch as Read,id,aid,1)).rejects.toMatchObject({status:404});expect(fetch).toHaveBeenCalledTimes(1);
});
test.each(["activity","budget"])("cross-day %s data rejected",async mode=>{
 const data=fixture();if(mode==="activity")data.activities.items[0].dayId="other";else data.budgets[0].dayId="other";
 await expect(readDay(fetchFor(data) as Read,id,dayId,1)).rejects.toMatchObject({status:409});
});
test("unauthenticated read propagates session failure without auxiliary requests",async()=>{
 const fetch=jest.fn().mockRejectedValue(new ApiError(401,"Expired"));
 await expect(readDay(fetch,id,dayId,1)).rejects.toMatchObject({status:401});expect(fetch).toHaveBeenCalledTimes(1);
});
test.each(["bad","",undefined,"x".repeat(24)])("invalid route id %s",value=>expect(validId(value)).toBe(false));
