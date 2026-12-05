"use strict";
// Input validators. Limits are application-level, not database schema claims.
function text(v, max) { return typeof v === "string" && v.trim().length > 0 && [...v].length <= max; }
function optionalText(v, max) { return v == null || (typeof v === "string" && [...v].length <= max); }
function display(v, max) { return text(v,max) && !/[<>&"'\x00-\x1f\x7f]/u.test(v); }
function optionalDisplay(v,max) { return v == null || v === "" || display(v,max); }
function integer(v,min,max) {
    return (typeof v === "number" || (typeof v === "string" && /^(0|[1-9]\d*)$/.test(v))) && Number.isSafeInteger(Number(v)) && Number(v) >= min && Number(v) <= max;
}
function optionalInteger(v,min,max) { return v == null || v === "" || integer(v,min,max); }
function id(v) { return integer(v,1,Number.MAX_SAFE_INTEGER); }
function date(v) { return typeof v === "string" && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v+"T00:00:00Z")) && new Date(v+"T00:00:00Z").toISOString().slice(0,10) === v; }
function time(v) { return typeof v === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(v); }
function param(req,res,next,v) { if (!id(v)) return res.status(400).json({success:false,message:"Invalid ID"}); next(); }
function list(v) {
    if (v == null || v === "") return true;
    if (typeof v === "string") { if (v.length > 10000) return false; try { v=JSON.parse(v); } catch { return false; } }
    return Array.isArray(v) && v.length <= 50 && v.every(x=>text(x,200));
}
module.exports={text,optionalText,display,optionalDisplay,integer,optionalInteger,id,date,time,param,list};
