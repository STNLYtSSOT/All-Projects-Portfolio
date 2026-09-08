from fastapi import FastAPI
from models import Product
from database import SessionLocal, engine
import database_models

app = FastAPI()

database_models.Base.metadata.create_all(bind=engine)

@app.get("/")

def see():
    return "This is shit"


products = [
    Product(id=1, name= "gamecube", description="low end console", price= 25.67, quantity= 77),
    Product(id=2, name= "rake", description= "farm tool", price= 65.67, quantity= 47),
    Product(id=3, name= "book collection", description="classic aristotle collection", price= 86.07, quantity= 17),
    Product(id=4, name= "water", description="big bottle of water", price= 35.55, quantity= 34)
    
]

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def init_db():
    db = SessionLocal()
    
    count = db.query(database_models.Product).count()
    
    if count == 0:
        for product in products:
            db.add(database_models.Product(**product.model_dump()))
    
        db.commit()
    
init_db()

@app.get("/products")
def get_my_products():
    #db-connection
    #db = SessionLocal()
    #query
    #db.query()
    return products

@app.get("/product/{id}")
def get_my_product_id(id:int):
        for product in products:
            if product.id == id:
                return product        
        return "product not found"
    
    
@app.post("/product")
def add_product(product: Product):
    products.append(product)
    return product


@app.put("/product")

def update_product(id: int, product:Product):
    for i in range(len(products)):
        if products[i].id == id:
            products[i] = product
            return "Product Added ..OK!!!"
    return "Are you ok over there Not found"

@app.delete("/product")

def delete_product(id:int):
    for i in range(len(products)):
        if products[i].id == id:
            del products[i]
            return "Product Deleted ..OK!!!"
    return "Are you ok over there Not found"