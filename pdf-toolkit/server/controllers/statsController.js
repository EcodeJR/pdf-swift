const User=require('../models/User');
const Conversion=require('../models/Conversion');
module.exports=async(req,res)=>{
  try{
    const user=await User.findById(req.user._id);
    const now=new Date();const month=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1));
    const records=await Conversion.find({userId:user._id,$or:[{expiresAt:null},{expiresAt:{$gt:now}}]}).select('fileSize');
    res.json({totalConversions:user.totalConversions||0,
      conversionsThisMonth:user.monthResetTime>=month?user.conversionsThisMonth||0:0,
      conversionsThisHour:now-user.hourResetTime<3600000?user.conversionsThisHour||0:0,
      conversionsLimit:user.isPremium?'Unlimited':require('../config/capabilities').free.conversionsPerHour,
      filesStored:records.length,storageUsed:records.reduce((n,r)=>n+r.fileSize,0),
      isPremium:user.isPremium,subscriptionStatus:user.subscriptionStatus,accountType:user.isPremium?'Premium':'Free'});
  }catch{res.status(503).json({message:'Statistics unavailable'});}
};
