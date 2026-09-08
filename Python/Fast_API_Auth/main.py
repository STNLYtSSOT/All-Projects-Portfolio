from fastapi import FastAPI, Depends
from contextlib import asynccontextmanager
from app.util.init_db import create_table
from app.routers.auth import authRouter
from app.util.protectRoute import get_current_user
from app.db.schema.user import UserOutput

@asynccontextmanager
async def lifespan(app: FastAPI):
    #Initialize DB at Start
    print ("All Checks Ok")
    create_table()
    yield # separation point

app = FastAPI(lifespan= lifespan)
app.include_router(router=authRouter, tags=["auth"], prefix="/auth")
#/auth/login
#/auth/sign up

@app.get("/App_Health_Check")
def core_console():
    return{"Status": "OK running....."}

@app.get("/App_Protected")
def read_protected(user : UserOutput = Depends(get_current_user)):
    return{"data": user}