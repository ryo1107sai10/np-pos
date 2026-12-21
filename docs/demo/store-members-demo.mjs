import {getCustomRole,roleLabels} from './role-policy.mjs';

export const demoMemberOwner = 'roles-demo-owner';
export const demoMemberProfile = 'role-25f694a7-aa7d-4c03-83a0-36e4e9459b4f';

function requireMember(value,message) {
  if (!value) throw new Error(message);
  return value;
}

export function createStoreMembersDemo() {
  const members=[
    {uid:demoMemberOwner,name:'三浦 晶',email:'owner@example.test',role:'admin',primary:true,source:'direct'},
    {uid:'roles-demo-manager',name:'佐伯 航',email:'manager@example.test',role:'manager',source:'direct'},
    {uid:'roles-demo-staff',name:'木村 美咲',email:'staff@example.test',role:'staff',source:'direct'},
    {uid:'roles-demo-cast',name:'如月 凛',email:'cast@example.test',role:'cast',source:'direct'},
    {uid:'roles-demo-group',name:'宮本 悠',email:'group@example.test',role:'staff',source:'group'},
  ];
  const invites=[];
  const blocks=[];
  const assignment=(state,choice)=>{
    if(Object.hasOwn(roleLabels,choice))return {role:choice,profileId:undefined};
    const profile=requireMember(getCustomRole(state,choice),'最新の役職を選んでください。');
    return {role:profile.base,profileId:choice};
  };
  const editable=uid=>requireMember(members.find(row=>row.uid===uid&&!row.primary),'対象のスタッフを選んでください。');
  const remove=(rows,row)=>rows.splice(rows.indexOf(row),1);
  return {
    listMembers(){return structuredClone({members,invites,blocks,canRestore:true});},
    inviteMember(state,input,choice){
      const email=input.trim().toLowerCase();
      requireMember(email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'メールアドレスを確認してください。');
      requireMember(!members.some(row=>row.email===email&&row.source==='direct'),'このメールアドレスは既に店舗に所属しています。');
      const role=assignment(state,choice);
      const existing=invites.find(row=>row.email===email);
      if(existing)Object.assign(existing,role);
      else invites.push({id:crypto.randomUUID(),email,...role});
    },
    updateMember(state,uid,choice){
      const member=editable(uid);
      requireMember(member.source==='direct','グループ経由の役職は店舗グループで変更してください。');
      Object.assign(member,assignment(state,choice));
    },
    removeMember(uid){
      const member=editable(uid);
      blocks.push({...member,...(member.source==='group'&&{groupRole:member.role})});
      remove(members,member);
    },
    restoreGroupMember(uid){
      const member=requireMember(blocks.find(row=>row.uid===uid&&row.groupRole),'グループ経由のアクセスを確認してください。');
      const {groupRole,...record}=member;
      members.push({...record,role:groupRole});
      remove(blocks,member);
    },
    cancelInvite(id){
      remove(invites,requireMember(invites.find(row=>row.id===id),'有効な招待を選んでください。'));
    },
  };
}
