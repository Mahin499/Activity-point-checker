import { Client,Storage } from "appwrite";
import {endpoint,projectId} from "./config";

export function webClient(jwt?:string){
 const client=new Client().setEndpoint(endpoint).setProject(projectId);
 if(jwt)client.setJWT(jwt);
 return {client,storage:new Storage(client)};
}
