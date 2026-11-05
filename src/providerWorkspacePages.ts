import type {OwnerPage} from "./useOwnerViewHistory";
type PageInfo={title:string;description:string;steps:string[]};
export const workspacePages:Record<OwnerPage,PageInfo>={
 overview:{title:"Home",description:"Choose what you want to do today.",steps:["Choose an action below."]},
 management:{title:"Customers",description:"Find and manage your customers.",steps:["Find a customer.","Choose the change.","Review and confirm."]},
 customers:{title:"Customers",description:"Find customers, block or unblock access, and change their price group.",steps:["Search by name, username or phone.","Open the customer and choose access or price group.","Review the change, then confirm."]},
 wallet:{title:"Add Money",description:"Add approved money to a customer wallet.",steps:["Find and choose the correct customer.","Enter the amount and why you are adding it.","Check the customer and amount before confirming."]},
 orders:{title:"Sales History",description:"See your customers' data and airtime purchases.",steps:["Choose a status to filter sales.","Open supplier details when needed.","Use Pending Sales to check unfinished purchases."]},
 pending:{title:"Pending Sales",description:"Check unfinished purchases and record a confirmed result.",steps:["Find the sale and copy its supplier reference.","Confirm the exact result with the supplier.","Review the result before completing the sale or refunding its original debit."]},
 ledger:{title:"Wallet History",description:"See money added, spent and refunded.",steps:["Check the customer and amount.","Read whether the entry is a credit, purchase or refund.","Use Sales History for delivery details."]},
 tiers:{title:"Customer Prices",description:"Give a group of customers its own data prices.",steps:["Create a price group, such as Resellers.","Choose the group and data plan, then set its price.","Open Customers to assign a customer to the group."]},
 audit:{title:"Activity Log",description:"See changes made in your provider account.",steps:["Find the action and date.","Expand an entry to inspect its recorded details."]},
 notifications:{title:"Send a Message",description:"Send an announcement to one customer or all your active customers.",steps:["Choose who should receive the message.","Write the title and message; add an image if available.","Review your message and audience, then send."]},
 branding:{title:"Logo & Colors",description:"Set the name, logo and colors customers see.",steps:["Upload your business logo.","Choose your name, tagline and colors.","Save, then open Preview App to check them."]},
 appearance:{title:"App Design",description:"Choose the customer app layout for your business.",steps:["Look at the available designs.","Choose the design you want customers to see.","Save and check Preview App."]},
 contacts:{title:"Contact Details",description:"Tell customers how to reach your business.",steps:["Enter your business contact details.","Save the details.","Customers can find them in My Provider on their profile."]},
 services:{title:"Available Services",description:"Choose which services customers can see.",steps:["Turn on the services you want to offer.","Connect a supplier and configure the required plans or limits.","Enable purchases on the Data Sales or Airtime Sales page when setup is ready."]},
 providers:{title:"API Connection",description:"Connect the supplier that delivers your customers' purchases.",steps:["Save your supplier API key in the connection form.","Run the connection test.","Choose the supplier for each service and save."]},
 plans:{title:"Data Plans",description:"Add data bundles and set your regular selling prices.",steps:["Add a plan with the correct supplier plan ID and network.","Check the supplier cost and set your selling price.","Confirm and enable the plan, then open Data Sales."]},
 "data-setup":{title:"Data Sales",description:"Check setup and turn customer data purchases on or off.",steps:["Check the supplier, service and available plans.","Complete any missing setup on its own page.","Enable data purchases when everything is ready."]},
 "airtime-settings":{title:"Airtime Sales",description:"Set airtime limits and turn airtime purchases on or off.",steps:["Check the airtime supplier is connected.","Enter minimum and maximum amounts; minimum must not exceed maximum.","Choose whether to enable purchases and save."]},
 payments:{title:"Payment Accounts",description:"Connect the payment service used to fund customer wallets.",steps:["Choose your payment gateway.","Save its credentials and complete verification.","For bank transfers, choose the banks customers may use."]},
 store:{title:"Preview App",description:"Check your customer storefront before sharing it.",steps:["Review your branding, services and plans.","Fix missing details on their settings pages.","Publish your store when ready."]},
 app:{title:"Share App",description:"Share your customer link, QR code and download link.",steps:["Copy your customer registration link or use Share Link.","Use the QR code on your posters or messages.","Send the Android download link when customers need the app."]}
};
export const workspaceGroups:{id:string;label:string;pages:OwnerPage[]}[]=[
 {id:"customers",label:"Customers & Money",pages:["customers","wallet","tiers"]},
 {id:"sales",label:"Sales & History",pages:["orders","pending","ledger","audit"]},
 {id:"app",label:"Your Customer App",pages:["branding","appearance","contacts","notifications","store","app"]},
 {id:"setup",label:"Selling Setup",pages:["services","providers","plans","data-setup","airtime-settings","payments"]}
];
