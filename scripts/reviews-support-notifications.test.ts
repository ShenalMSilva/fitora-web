import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { StoreUser } from "../src/lib/store";

const root=mkdtempSync(path.join(os.tmpdir(),"fitora-reviews-support-test-"));
process.env.FITORA_DATA_DIR=root;
process.env.FITORA_ADMIN_EMAIL="reviews-admin@example.test";
process.env.FITORA_ADMIN_PASSWORD="temporary-review-admin-password";
let store!:typeof import("../src/lib/store");let database!:typeof import("../src/lib/db");let reviews!:typeof import("../src/lib/reviews");let support!:typeof import("../src/lib/support");let notices!:typeof import("../src/lib/notifications");
let admin!:StoreUser;let customer!:StoreUser;let other!:StoreUser;let agent!:StoreUser;
before(async()=>{store=await import("../src/lib/store");database=await import("../src/lib/db");reviews=await import("../src/lib/reviews");support=await import("../src/lib/support");notices=await import("../src/lib/notifications");
 store.storeDb();await store.createAdminUserFromEnvironment();const db=database.db();admin=db.prepare("SELECT id,name,email,role,active FROM StoreUser WHERE email=?").get(process.env.FITORA_ADMIN_EMAIL) as StoreUser;
 customer=await store.registerCustomer("Review Customer","review-customer@example.test","temporary-customer-password");other=await store.registerCustomer("Other Customer","other-customer@example.test","temporary-other-password");
 const staff=await store.createStaffAccount(admin,{name:"Support Agent",email:"support-agent@example.test",password:"temporary-support-password",role:"SUPPORT"}) as {id:string};agent=db.prepare("SELECT id,name,email,role,active FROM StoreUser WHERE id=?").get(staff.id) as StoreUser;});
after(()=>{database.db().close();for(const key of ["FITORA_ADMIN_EMAIL","FITORA_ADMIN_PASSWORD","FITORA_DATA_DIR"])delete process.env[key];if(path.resolve(root).startsWith(path.resolve(os.tmpdir())))rmSync(root,{recursive:true,force:true});});

test("verified reviews require delivered paid orders and stay unpublished until admin moderation",()=>{
 const db=database.db();const product=store.productsForShop()[0];const variant=product.variants[0];store.receiveStock(admin,variant.id,4,"review test stock");store.addCartItem(customer.id,variant.id,1);
 const order=store.placeOrder(customer,{customerName:customer.name,phone:"0771234567",addressLine1:"10 Test Road",city:"Colombo",paymentMethod:"COD"},"review-support-order-0001");
 const item=db.prepare("SELECT id FROM StoreOrderItem WHERE orderId=?").get(order.id) as {id:string};
 assert.throws(()=>reviews.saveReview(customer,{orderItemId:item.id,rating:5,title:"Great",body:"This review was written before delivery."}),/verified delivered purchase/i);
 db.prepare("UPDATE StoreOrder SET paymentStatus='PAID',fulfillmentStatus='DELIVERED' WHERE id=?").run(order.id);
 const delivered=store.customerOrders(customer.id).find(row=>(row as unknown as {id:string}).id===order.id) as unknown as {items:{id:string;productId:string}[]};
 assert.equal(delivered.items[0].id,item.id);assert.equal(delivered.items[0].productId,product.id);
 const eligible=reviews.productReviewData(product.id,customer) as {eligible:{orderItemId:string}[]};
 assert.equal(eligible.eligible[0]?.orderItemId,item.id);
 const reviewId=reviews.saveReview(customer,{orderItemId:item.id,rating:5,title:"Great fit",body:"The fabric feels good and the size was right."});
 assert.equal(reviews.productReviewData(product.id,customer).count,0);
 const strangerPending=reviews.productReviewData(product.id,other) as {count:number;reviews:unknown[];own:unknown[]};
 const ownerPending=reviews.productReviewData(product.id,customer) as {own:{id:string;body:string;status?:string;moderationNote?:string}[]};
 assert.equal(strangerPending.count,0);assert.equal(strangerPending.reviews.length,0);assert.equal(strangerPending.own.length,0);
 assert.equal(ownerPending.own[0]?.id,reviewId);assert.equal(ownerPending.own[0]?.body,"The fabric feels good and the size was right.");
 assert.equal("status" in ownerPending.own[0],false);assert.equal("moderationNote" in ownerPending.own[0],false);
 assert.throws(()=>reviews.reviewQueue(agent),/permission/i);
 reviews.moderateReview(admin,reviewId,{status:"REJECTED",note:"Private moderation note"});
 const ownerRejected=reviews.productReviewData(product.id,customer) as {own:{id:string}[]};
 const otherRejected=reviews.productReviewData(product.id,other) as {count:number;reviews:unknown[];own:unknown[]};
 assert.equal(ownerRejected.own[0]?.id,reviewId);assert.equal(otherRejected.count,0);assert.equal(otherRejected.reviews.length,0);assert.equal(otherRejected.own.length,0);
 assert.equal(notices.notificationList(customer).items.some(item=>item.kind==="REVIEW_MODERATED"),false);
 reviews.moderateReview(admin,reviewId,{status:"APPROVED"});const published=reviews.productReviewData(product.id,customer);
 assert.equal(published.count,1);assert.equal(published.average,5);assert.equal((published.reviews[0] as {title:string}).title,"Great fit");
 const otherPublished=reviews.productReviewData(product.id,other) as {count:number;reviews:{title:string}[];own:unknown[]};
 assert.equal(otherPublished.count,1);assert.equal(otherPublished.reviews[0]?.title,"Great fit");assert.equal(otherPublished.own.length,0);
 assert.throws(()=>reviews.saveReview(customer,{orderItemId:item.id,rating:4,title:"Edit",body:"Editing an already approved review is not allowed."}),/already has a review/i);
 assert.equal(notices.notificationList(customer).items.some(item=>item.kind==="REVIEW_MODERATED"),false);
});

test("support ticket history, staff assignment and customer ownership are enforced",()=>{
 const id=support.createSupportTicket(customer,{category:"ORDER",priority:"HIGH",subject:"Where is my order?",message:"Please help me understand the latest status."});
 assert.equal(support.supportTickets(customer).tickets.length,1);assert.equal(support.supportTickets(agent).tickets.length,1);
 assert.throws(()=>support.updateSupportTicket(other,id,{action:"reply",message:"This is not my ticket."}),/not found/i);
 support.updateSupportTicket(agent,id,{action:"assign",assigneeId:agent.id});
 support.updateSupportTicket(agent,id,{action:"reply",message:"I am checking the tracking details."});
 support.updateSupportTicket(agent,id,{action:"escalate"});
 const ticket=support.supportTickets(customer).tickets[0] as unknown as {status:string;entries:{kind:string}[]};
 assert.equal(ticket.status,"ESCALATED");assert.ok(ticket.entries.some(entry=>entry.kind==="ASSIGNED"));assert.ok(ticket.entries.some(entry=>entry.kind==="ESCALATED"));
 assert.ok(notices.notificationList(customer).items.some(item=>item.kind==="SUPPORT_REPLY"));
});

test("notification ownership and unread/read states are persisted",()=>{
 const db=database.db();const before=notices.notificationList(customer).unread;notices.addNotification(db,customer.id,"TEST","Hello","A test notification","/account");
 let state=notices.notificationList(customer);assert.equal(state.unread,before+1);const id=state.items.find(item=>item.title==="Hello")!.id;
 assert.throws(()=>notices.markNotification(other,id),/not found/i);
 state=notices.markNotification(customer,id);assert.equal(state.unread,before);assert.ok(state.items.find(item=>item.id===id)?.readAt);
 notices.addNotification(db,customer.id,"TEST","One","First","/account");notices.addNotification(db,customer.id,"TEST","Two","Second","/account");
 assert.equal(notices.markNotification(customer,"all").unread,0);
});
