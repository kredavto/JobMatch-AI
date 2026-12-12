export default function BuildStamp(){
 const buildId=process.env.NEXT_PUBLIC_BUILD_ID;
 const builtAt=process.env.NEXT_PUBLIC_BUILD_DATE;
 if(!buildId||!builtAt)return null;

 const date=builtAt.slice(0,10);
 const time=builtAt.slice(11,16);
 return <> · Сборка {buildId.slice(0,7)} · <time dateTime={builtAt}>{date} {time} UTC</time></>;
}
